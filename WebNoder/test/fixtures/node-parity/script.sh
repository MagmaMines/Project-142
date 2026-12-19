#!/bin/sh
# comment line
set -e
echo "args: $# [$1] [$2] all=$@"   # trailing comment
NAME=world
echo "hello $NAME from $(basename $0)"
cd sub-script 2>/dev/null || mkdir -p sub-script
cat <<TXT
heredoc $NAME
TXT
false || echo "recovered"
echo "sum $(( $# + 40 ))"
false
echo "not reached"
