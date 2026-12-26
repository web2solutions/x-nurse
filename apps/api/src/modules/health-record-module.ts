import {
  FileGrantIssuer, NodeStreamInflater, PostgresJobRuns, PostgresLabProposalStore,
  PostgresLabStore, PostgresProgressStore,
} from '@x-nurse/adapters';
import {
  LabBook, LabProposals, LabReader, ProgressBook,
} from '@x-nurse/application';
import { labPaths, progressPaths } from '@x-nurse/contracts';
import FilesController from '../files-controller';
import LabProposalsController from '../lab-proposals-controller';
import LabsController from '../labs-controller';
import ProgressController from '../progress-controller';
import Router, { type Route } from '../router';
import type SharedServices from '../shared-services';
import type Module from './module';

/** Sealed health records: progress, files, and lab results. */
export default class HealthRecordModule implements Module {
  readonly #files: FilesController;

  readonly #progress: ProgressController;

  readonly #labs: LabsController;

  readonly #labProposalRoutes: LabProposalsController;

  constructor(shared: SharedServices) {
    const {
      clock, config, database, fileStore, gate, ports, vault,
    } = shared;
    const fileGrants = new FileGrantIssuer(config.accessTokenSecret, clock);
    this.#files = new FilesController(fileStore, fileGrants);
    this.#progress = new ProgressController(
      new ProgressBook(
        new PostgresProgressStore(database, vault),
        fileStore,
        fileGrants,
        ports.ids,
        clock,
      ),
      gate,
    );
    const labBook = new LabBook(
      new PostgresLabStore(database, vault),
      fileStore,
      fileGrants,
      ports.ids,
      clock,
    );
    this.#labs = new LabsController(labBook, gate);
    // Sealed lab result proposals (001/FR-040, decision 0019 item 19): one store serves the
    // customer routes as app_customer and the expiry sweep as app_job; the reading is local
    // (002/FR-014), never sent to an outside model.
    const labProposalStore = new PostgresLabProposalStore(database, vault);
    const labProposals = new LabProposals({
      store: labProposalStore,
      expiry: labProposalStore,
      files: fileStore,
      grants: fileGrants,
      book: labBook,
      reader: new LabReader(new NodeStreamInflater()),
      ids: ports.ids,
      clock,
    });
    this.#labProposalRoutes = new LabProposalsController(labProposals, gate, {
      jobSecret: config.jobSecret,
      jobRuns: new PostgresJobRuns(database),
      ids: ports.ids,
      clock,
    });
  }

  routes(): Route[] {
    return new Router()
      .add('GET', progressPaths.records, (request) => this.#progress.list(request))
      .add('PUT', progressPaths.day, (request) => this.#progress.save(request))
      .add('DELETE', progressPaths.day, (request) => this.#progress.remove(request))
      .add('POST', progressPaths.photos, (request) => this.#progress.addPhoto(request))
      .add('DELETE', progressPaths.photo, (request) => this.#progress.removePhoto(request))
      .add('GET', progressPaths.file, (request) => this.#files.download(request))
      .add('GET', labPaths.exams, (request) => this.#labs.list(request))
      .add('POST', labPaths.exams, (request) => this.#labs.add(request))
      .add('GET', labPaths.exam, (request) => this.#labs.one(request))
      .add('PUT', labPaths.exam, (request) => this.#labs.edit(request))
      .add('DELETE', labPaths.exam, (request) => this.#labs.remove(request))
      .add('GET', labPaths.examProposals, (request) => this.#labProposalRoutes.list(request))
      .add('POST', labPaths.examProposals, (request) => this.#labProposalRoutes.create(request))
      .add('POST', labPaths.examProposalConfirm, (request) => (
        this.#labProposalRoutes.confirm(request)
      ))
      .add('DELETE', labPaths.examProposal, (request) => this.#labProposalRoutes.discard(request))
      .add('POST', labPaths.jobExamProposalExpiry, (request) => (
        this.#labProposalRoutes.sweepExpired(request)
      ))
      .routes();
  }
}
