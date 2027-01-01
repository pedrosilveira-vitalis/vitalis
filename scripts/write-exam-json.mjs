/** Serialise the way these files are already stored: indent 1, ASCII-escaped,
 *  trailing newline. Writing raw Unicode instead rewrites every line that
 *  contains a subscript or a dash, which buries one real change in 119 fake
 *  ones and makes the diff unreviewable. */
export function serialise(data) {
  return JSON.stringify(data, null, 1).replace(
    /[\u0080-\uffff]/g,
    c => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"),
  ) + "\n";
}
