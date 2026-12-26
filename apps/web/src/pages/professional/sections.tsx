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
import { GrantedBodyWrite, GrantedPlanWrite } from './granted-writes';

type Content = GrantedSectionResponse['content'];

function Diary({ days }: Extract<Content, { section: 'diary' }>) {
  const shown = days.filter(({ entries }) => entries.length > 0).reverse();
  if (shown.length === 0) {
    return (
      <div data-testid="granted-diary">
        <Nothing>{say('No food logged this week.')}</Nothing>
      </div>
    );
  }
  const today = shown[0]!.localDay;
  return (
    <div className="space-y-3" data-testid="granted-diary">
      {shown.map((day) => (
        <GrantedDiaryDay key={day.localDay} localDay={day.localDay} today={today} day={day} />
      ))}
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
    case 'diary': return <Diary {...content} />;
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
    case 'record': return <GrantedRecord {...content} />;
    default: return <GrantedAssessment {...content} />;
  }
}
