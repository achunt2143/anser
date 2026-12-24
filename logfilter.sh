#!/bin/bash
# Show what matters in the last run's log.
grep -avE '^\s*$|GeckoBridge|WindowTracker|console.debug|TabTracker|UTM:SVC|WifiApi|WifiNetwork|Shell.js: (StateCh|Location|Status|Progress|Security)|services.settings' "${1:-$HOME/anser/logs/run.log}" | cut -c1-260 | awk '!s[$0]++'
