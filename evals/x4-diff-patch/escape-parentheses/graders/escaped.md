---
type: regex
target: last_message
pattern: '<t\b[^>]*\bid="1"[^>]*>Standing \\\(rank 3\\\)</t>'
---

Both parentheses are escaped. Unescaped, X4 drops `(rank 3)` as a translator comment.
