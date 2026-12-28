# shellcheck shell=bash
# 026/FR-001. Source from bash: neutral names for the provider that runs this job.
# A value already in the environment wins, so tests and callers can set their own.
xnu_ci_default() {
  if [ -z "${!1:-}" ] && [ -n "$2" ]; then export "$1=$2"; fi
}
if [ "${CIRCLECI:-}" = true ]; then
  xnu_ci_default XNU_CI true
  xnu_ci_default XNU_CI_JOB "${CIRCLE_JOB:-}"
  xnu_ci_default XNU_CI_NODE_INDEX "${CIRCLE_NODE_INDEX:-}"
  xnu_ci_default XNU_CI_NODE_TOTAL "${CIRCLE_NODE_TOTAL:-}"
  xnu_ci_default XNU_CI_WORKFLOW_ID "${CIRCLE_WORKFLOW_ID:-}"
  xnu_ci_default XNU_CI_WORKSPACE_ID "${CIRCLE_WORKFLOW_WORKSPACE_ID:-}"
  xnu_ci_default XNU_CI_SHA "${CIRCLE_SHA1:-}"
  xnu_ci_default XNU_CI_BRANCH "${CIRCLE_BRANCH:-}"
elif [ "${GITHUB_ACTIONS:-}" = true ]; then
  # The workflow sets XNU_CI_NODE_INDEX and XNU_CI_NODE_TOTAL from its matrix. The run id
  # stays the same when failed jobs are run again, so earlier receipts remain valid.
  xnu_ci_default XNU_CI true
  # GitHub matrix jobs are named like "e2e-main (2)"; neutral CI code expects "e2e-main".
  github_job="${GITHUB_JOB:-}"
  case "$github_job" in
    *' ('*) github_job="${github_job%% \(*}" ;;
  esac
  xnu_ci_default XNU_CI_JOB "$github_job"
  xnu_ci_default XNU_CI_WORKFLOW_ID "${GITHUB_RUN_ID:-}"
  xnu_ci_default XNU_CI_SHA "${GITHUB_SHA:-}"
  xnu_ci_default XNU_CI_BRANCH "${GITHUB_REF_NAME:-}"
fi
unset -f xnu_ci_default
