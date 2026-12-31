#!/usr/bin/env bash
# CPU and memory of the containers as CSV, every 2 seconds. Run on the server during a load test.
echo "time,container,cpu,memory"
while true; do
  now=$(date +%T)
  docker stats --no-stream --format '{{.Name}},{{.CPUPerc}},{{.MemUsage}}' | grep '^lectureflow' | sed "s|^|$now,|"
  sleep 2
done
