// Text as a DWG has to store it for the leading CAD app to hold the text of the drawing.
//
// The leading CAD app's DWG reader takes a backslash, "M+", a digit from 1 to 5 and four hex digits
// as one character of a multibyte code page, the way old files wrote Japanese, Chinese and Korean
// text. It does so once, from left to right, and does not look again at what it made. It leaves
// `\U+XXXX` alone, which only its DXF reader decodes. tsdraft's DXF writer escapes both forms, so
// from the DXF the leading CAD app holds the text as the drawing has it, and toDWG has to do the
// same for the one form a DWG decodes.

/** A backslash that starts a multibyte escape, in either letter case. */
const MULTIBYTE_START = /\\(?=[Mm]\+[1-5][0-9A-Fa-f]{4})/g;

/**
 * The backslash as a multibyte escape of its own: byte 0x5C of code page 1. The leading CAD app's
 * DWG reader makes a backslash of it and reads on after it, so what follows stays as written.
 */
const BACKSLASH = "\\M+1005C";

/** The text to store in a DWG so that the leading CAD app holds `value`. */
export function dwgText(value: string): string {
  return value.replace(MULTIBYTE_START, BACKSLASH);
}
