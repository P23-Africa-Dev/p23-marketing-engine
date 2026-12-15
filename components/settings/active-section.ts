/** Sections scroll to 96px from the top (scroll-mt-24); a little slack catches them there. */
const ACTIVE_OFFSET = 120;

/**
 * The section being read, for highlighting the nav: the last one whose top
 * has scrolled up to just under the navbar, or the last section once the
 * page is scrolled to the bottom (short final sections never reach the top).
 */
export function pickActiveSection<T extends string>(
  sections: { id: T; top: number }[],
  atBottom: boolean,
  offset = ACTIVE_OFFSET,
): T | undefined {
  if (sections.length === 0) return undefined;
  if (atBottom) return sections[sections.length - 1].id;
  let active = sections[0].id;
  for (const section of sections) {
    if (section.top <= offset) active = section.id;
  }
  return active;
}
