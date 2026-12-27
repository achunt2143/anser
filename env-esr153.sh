# Source this before building the engine on Firefox ESR 153.
export PYENV_VERSION=3.12.12
export PATH="$HOME/.pyenv/versions/3.12.12/bin:$PATH"
export MOZCONFIG="$HOME/anser/mozconfig-esr153"
export MOZBUILD_STATE_PATH="$HOME/anser/.mozbuild-state-esr153"
export MACH_BUILD_PYTHON_NATIVE_PACKAGE_SOURCE=none
export DISABLE_TELEMETRY=1
# A compiler cache of its own, so that Vela's keeps its place.
export SCCACHE_DIR="$HOME/anser/.sccache"
export SCCACHE_CACHE_SIZE=20G
export SCCACHE_SERVER_PORT=4336
unset PYTHONPATH
