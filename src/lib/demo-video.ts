// The demo video on /bemutato (the link sent in outreach emails). Paste the
// share link here: a Google Drive file ("Anyone with the link can view") or a
// YouTube video (unlisted is fine). Empty: the page says the video is coming.
export const DEMO_VIDEO_LINK = "";

/** The player address for a Drive or YouTube share link, or null if it isn't one. */
export function embedUrl(link: string): string | null {
  const drive = link.match(/drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]{10,})/);
  if (drive) return `https://drive.google.com/file/d/${drive[1]}/preview`;
  const youtube = link.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{6,})/);
  if (youtube) return `https://www.youtube-nocookie.com/embed/${youtube[1]}?rel=0&modestbranding=1`;
  return null;
}
