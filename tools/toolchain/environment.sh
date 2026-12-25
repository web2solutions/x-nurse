# Source from an engineering shell, never a production application entry point.
# Each child inherits the guard. Preserve caller-supplied Node options and quote spaces.
xnu_toolchain_root=$(git rev-parse --show-toplevel) || return 1
# A legacy host override must never enter a Bun launch or dependency lifecycle.
unset XNU_NODE_EXECUTABLE
xnu_toolchain_preload="--require=\"${xnu_toolchain_root}/tools/toolchain/runtime.cjs\""
case "${NODE_OPTIONS-}" in
  *"${xnu_toolchain_preload}"*) ;;
  *) NODE_OPTIONS="${NODE_OPTIONS:+${NODE_OPTIONS} }${xnu_toolchain_preload}" ;;
esac
export NODE_OPTIONS
XNU_TOOLING_RUNTIME=required
export XNU_TOOLING_RUNTIME
# Bun 1.4.5 owns its descendants even if a supervising shell is force-killed.
BUN_FEATURE_FLAG_NO_ORPHANS=1
export BUN_FEATURE_FLAG_NO_ORPHANS
unset xnu_toolchain_root xnu_toolchain_preload
