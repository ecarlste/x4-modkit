grep() {
  if [ "$#" -eq 2 ] && [ "$1" = "-c" ] && [ "$2" = "." ]; then
    local n=0 l
    while IFS= read -r l || [ -n "$l" ]; do [ -n "$l" ] && n=$((n+1)); done
    echo "$n"; [ "$n" -gt 0 ]
  else command grep "$@"; fi
}
