import type { Sequelize, Transaction } from 'sequelize';
import { withAccount } from './group-access';

/** One write of the plan of an account at a time, whichever store it comes from. */
export default class PlanLock {
  /** What `work` reads of the plan holds until its transaction ends. */
  static hold<Result>(
    sequelize: Sequelize,
    memberId: string,
    work: (transaction: Transaction) => Promise<Result>,
  ): Promise<Result> {
    return withAccount(sequelize, memberId, async (transaction) => {
      await sequelize.query(
        "SELECT pg_advisory_xact_lock(hashtextextended('nutrition-plan:' || :memberId, 0))",
        { replacements: { memberId }, transaction },
      );
      return work(transaction);
    });
  }
}
