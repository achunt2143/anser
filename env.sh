# Source this before building the Anser engine.
export PYENV_VERSION=3.11.7
export PATH="$HOME/.pyenv/versions/3.11.7/bin:$PATH"
export MOZCONFIG="$HOME/anser/mozconfig-anser"
export MOZBUILD_STATE_PATH="$HOME/anser/.mozbuild-state"
export MACH_BUILD_PYTHON_NATIVE_PACKAGE_SOURCE=none
export DISABLE_TELEMETRY=1
unset PYTHONPATH
