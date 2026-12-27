import type { GrantedSectionResponse } from '@x-nurse/contracts';
import { Nothing } from '../nutrition/evolution-parts';
import { say } from '../../say';
import {
  GrantedAssessment,
  GrantedBody,
  GrantedDiaryDay,
  GrantedPlan,
  GrantedRecord,
} from './granted-instruments';
import {
  GrantedAssessmentWrite,
  GrantedBodyWrite,
  GrantedDiaryWrite,
  GrantedPlanWrite,
  GrantedRecordWrite,
} from './granted-writes';

type Content = GrantedSectionResponse['content'];

function Diary({
  days, personId, token, today, writable, onWritten,
}: Extract<Content, { section: 'diary' }> & {
  personId: string;
  token: string;
  today: string;
  writable: boolean;
  onWritten: () => void;
}) {
  const shown = days.filter(({ entries }) => entries.length > 0).reverse();
  const anchor = shown[0]?.localDay ?? today;
  return (
    <div className="space-y-4" data-testid="granted-diary">
      {shown.length === 0 ? <Nothing>{say('No food logged this week.')}</Nothing> : (
        <div className="space-y-3">
          {shown.map((day) => (
            <GrantedDiaryDay key={day.localDay} localDay={day.localDay} today={anchor} day={day} />
          ))}
        </div>
      )}
      {writable ? (
        <GrantedDiaryWrite
          personId={personId}
          token={token}
          localDay={today}
          onSaved={onWritten}
        />
      ) : null}
    </div>
  );
}

/** One granted section with the member instruments (033/FR-004 to FR-008). */
export function GrantedContent({
  content, personId, token, today, writable, onWritten,
}: {
  content: Content;
  personId: string;
  token: string;
  today: string;
  writable: boolean;
  onWritten: () => void;
}) {
  switch (content.section) {
    case 'diary': return (
      <Diary
        {...content}
        personId={personId}
        token={token}
        today={today}
        writable={writable}
        onWritten={onWritten}
      />
    );
    case 'body': return (
      <div className="space-y-4">
        <GrantedBody {...content} />
        {writable ? (
          <GrantedBodyWrite
            personId={personId}
            token={token}
            localDay={today}
            onSaved={onWritten}
          />
        ) : null}
      </div>
    );
    case 'plan': return (
      <div className="space-y-4">
        <GrantedPlan {...content} />
        {writable ? (
          <GrantedPlanWrite
            personId={personId}
            token={token}
            today={today}
            onSaved={onWritten}
          />
        ) : null}
      </div>
    );
    case 'record': {
      const checkIn = content.checkIns.find((one) => one.localDay === today) ?? null;
      return (
        <div className="space-y-4">
          <GrantedRecord {...content} />
          {writable ? (
            <GrantedRecordWrite
              key={today}
              personId={personId}
              token={token}
              localDay={today}
              initial={checkIn}
              onSaved={onWritten}
            />
          ) : null}
        </div>
      );
    }
    default: return (
      <div className="space-y-4">
        <GrantedAssessment {...content} />
        {writable ? (
          <GrantedAssessmentWrite
            key={content.assessment?.updatedOn ?? 'new'}
            personId={personId}
            token={token}
            initial={content.assessment}
            onSaved={onWritten}
          />
        ) : null}
      </div>
    );
  }
}
