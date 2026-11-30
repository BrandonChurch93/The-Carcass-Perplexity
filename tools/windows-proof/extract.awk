# Extract labeled fenced Bash blocks; leave only the indentation of the Markdown behind.
/^[ ]*~~~bash[[:space:]]*$/ {
  indent = index($0, "~~~") - 1
  active = 1
  first = 1
  next
}
active && /^[ ]*~~~[[:space:]]*$/ { close(file); active = 0; next }
active {
  line = substr($0, indent + 1)
  if (first) {
    if (line !~ /^# [A-Z][A-Za-z0-9-]*/) exit 1
    match(line, /^# [A-Z][A-Za-z0-9-]*/)
    key = substr(line, 3, RLENGTH - 2)
    if (seen[key]++) exit 2
    file = out "/" key ".bash"
    print key
    first = 0
  }
  print line > file
}
END { if (active || length(seen) == 0) exit 3 }
