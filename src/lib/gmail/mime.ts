import { randomBytes } from 'node:crypto';

export interface OutgoingEmail {
  fromAddress: string;
  fromName: string;
  to: string;
  replyTo: string | null;
  subject: string;
  body: string;
  attachment: { filename: string; contentType: string; bytes: Uint8Array };
}

const CRLF = '\r\n';
const ADDRESS = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;

/** Exactly one plain address. Lists, names and line breaks are all refused. */
export function isPlainAddress(value: string): boolean {
  return value.length <= 254 && ADDRESS.test(value);
}

function address(value: string): string {
  if (!isPlainAddress(value)) throw new Error('Not a valid email address.');
  return value;
}

/** Line breaks and other control characters become spaces, so text can never start a new header. */
function oneLine(value: string): string {
  return value.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/g, ' ').replace(/ {2,}/g, ' ').trim();
}

/** RFC 2047: UTF-8 in base64 pieces of at most 75 characters, never cut inside a character. */
function encodedWords(text: string): string {
  const pieces: string[] = [];
  let piece = '';
  for (const char of text) {
    if (Buffer.byteLength(piece + char) > 42) {
      pieces.push(piece);
      piece = '';
    }
    piece += char;
  }
  if (piece) pieces.push(piece);
  return pieces.map((p) => `=?UTF-8?B?${Buffer.from(p).toString('base64')}?=`).join(`${CRLF} `);
}

export function headerText(value: string): string {
  const text = oneLine(value);
  // Long lines and anything that already looks encoded go through encoding as well
  return /^[\x20-\x7e]*$/.test(text) && !text.includes('=?') && text.length <= 66 ? text : encodedWords(text);
}

function mailbox(name: string, addr: string): string {
  const clean = oneLine(name).replace(/["\\<>]/g, '');
  if (!clean) return address(addr);
  const encoded = headerText(clean);
  return `${encoded === clean ? `"${clean}"` : encoded}${encoded.length > 40 ? CRLF : ''} <${address(addr)}>`;
}

function base64Lines(data: Uint8Array | string): string {
  const b64 = (typeof data === 'string' ? Buffer.from(data, 'utf8') : Buffer.from(data)).toString('base64');
  return (b64.match(/.{1,76}/g) ?? []).join(CRLF);
}

/** Asha Devi Rao -> Asha-Rao-Resume.pdf. Letters outside a-z that cannot be simplified are left out. */
export function resumeFilename(fullName: string, extension: string): string {
  const words = fullName
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .split(/\s+/)
    .map((w) => w.replace(/[^A-Za-z0-9]/g, ''))
    .filter(Boolean);
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return `${[...picked.map((w) => w.slice(0, 40)), 'Resume'].join('-')}.${extension}`;
}

/** Works out the file type from its first bytes, not from its name. Null when it is not a resume document. */
export function resumeType(bytes: Uint8Array): { extension: string; contentType: string } | null {
  const head = Buffer.from(bytes.subarray(0, 1024));
  if (head.includes('%PDF-')) return { extension: 'pdf', contentType: 'application/pdf' };
  if (head.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 3, 4]))) {
    return { extension: 'docx', contentType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };
  }
  if (head.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0]))) return { extension: 'doc', contentType: 'application/msword' };
  return null;
}

/** The complete message. Gmail adds the date and message id itself. */
export function buildMessage(email: OutgoingEmail): string {
  // Base64 never contains an underscore, so this line cannot appear inside a part
  const boundary = `=_fm_${randomBytes(18).toString('hex')}`;
  const filename = email.attachment.filename.replace(/[^A-Za-z0-9._-]/g, '');
  const contentType = email.attachment.contentType.replace(/[^a-z0-9./+-]/gi, '');
  return [
    `From: ${mailbox(email.fromName, email.fromAddress)}`,
    `To: ${address(email.to)}`,
    ...(email.replyTo ? [`Reply-To: ${address(email.replyTo)}`] : []),
    `Subject: ${headerText(email.subject)}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(email.body.replace(/\r\n?|\n/g, CRLF)),
    `--${boundary}`,
    `Content-Type: ${contentType}; name="${filename}"`,
    'Content-Transfer-Encoding: base64',
    `Content-Disposition: attachment; filename="${filename}"`,
    '',
    base64Lines(email.attachment.bytes),
    `--${boundary}--`,
    '',
  ].join(CRLF);
}
