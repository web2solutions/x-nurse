import type { DayCheckIn, GrantedSectionResponse } from '@x-nurse/contracts';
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
  content, personId, token, today, todayCheckIn, recordWriteReady, writable, onWritten,
}: {
  content: Content;
  personId: string;
  token: string;
  today: string;
  /** Today's check-in for writes; loaded outside the visible week (033). */
  todayCheckIn?: DayCheckIn | null;
  recordWriteReady?: boolean;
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
      let write = null;
      if (writable && recordWriteReady !== false) {
        write = (
          <GrantedRecordWrite
            personId={personId}
            token={token}
            localDay={today}
            initial={todayCheckIn ?? null}
            onSaved={onWritten}
          />
        );
      } else if (writable) {
        write = <p role="status" className="text-sm text-muted">{say('Opening…')}</p>;
      }
      return (
        <div className="space-y-4">
          <GrantedRecord {...content} />
          {write}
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
