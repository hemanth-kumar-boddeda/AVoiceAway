#!/bin/bash
# Rebuilds the Bite worktree and restarts the :3510 preview (stops only what listens on 3510).
cd "$(dirname "$0")/.." || exit 1
npm run build > "${BITE_LOG:-/tmp/bite-build.log}" 2>&1 || { echo "BUILD FAILED"; tail -20 "${BITE_LOG:-/tmp/bite-build.log}"; exit 1; }
for pid in $(netstat -ano | grep ":3510 " | grep LISTENING | awk '{print $5}' | sort -u); do taskkill //PID "$pid" //F > /dev/null 2>&1; done
sleep 1
(tools/bite-serve.sh > "${BITE_SERVER_LOG:-/tmp/bite-server.log}" 2>&1 &)
for i in $(seq 1 40); do curl -s -m 2 http://localhost:3510/api/health > /dev/null 2>&1 && { echo "preview up"; exit 0; }; sleep 1; done
echo "preview did not start"; exit 1
