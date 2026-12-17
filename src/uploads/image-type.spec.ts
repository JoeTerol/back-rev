import { detectImage } from './image-type';

const filler = Buffer.from('datos-de-prueba');

describe('detectImage', () => {
  const recognized: Array<[string, Buffer, string, string]> = [
    [
      'a JPEG',
      Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), filler]),
      'jpg',
      'image/jpeg',
    ],
    [
      'a PNG',
      Buffer.concat([
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        filler,
      ]),
      'png',
      'image/png',
    ],
    [
      'a GIF87a',
      Buffer.concat([Buffer.from('GIF87a'), filler]),
      'gif',
      'image/gif',
    ],
    [
      'a GIF89a',
      Buffer.concat([Buffer.from('GIF89a'), filler]),
      'gif',
      'image/gif',
    ],
    [
      'a WebP',
      Buffer.concat([
        Buffer.from('RIFF'),
        Buffer.from([0x20, 0, 0, 0]),
        Buffer.from('WEBPVP8 '),
        filler,
      ]),
      'webp',
      'image/webp',
    ],
  ];

  it.each(recognized)(
    'should recognize %s',
    (_name, buffer, extension, mimeType) => {
      expect(detectImage(buffer)).toEqual({ extension, mimeType });
    },
  );

  const refused: Array<[string, Buffer]> = [
    [
      'an SVG',
      Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'),
    ],
    ['an HTML page', Buffer.from('<html><body></body></html>')],
    [
      'a WAV audio (RIFF but not WebP)',
      Buffer.concat([
        Buffer.from('RIFF'),
        Buffer.from([0x20, 0, 0, 0]),
        Buffer.from('WAVEfmt '),
        filler,
      ]),
    ],
    ['an empty file', Buffer.alloc(0)],
    ['a truncated JPEG signature', Buffer.from([0xff, 0xd8])],
    ['a truncated PNG signature', Buffer.from([0x89, 0x50, 0x4e, 0x47])],
  ];

  it.each(refused)('should answer null for %s', (_name, buffer) => {
    expect(detectImage(buffer)).toBeNull();
  });
});