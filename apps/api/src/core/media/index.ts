/**
 * Core · media/index.ts
 * What a picture or a video says beyond what it shows, and taking it out.
 * Layer: core.
 */

export { samePicture } from './drawn';
export * from './patches';
export { PICTURES_WITH_NOTES, withoutPrivateParts, type CleanPicture } from './picture-privacy';
export { isMovie, privatePartsOfVideo, type FilmNotes } from './video-privacy';
