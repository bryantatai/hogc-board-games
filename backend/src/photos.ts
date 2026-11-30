// Return photos go to one private Drive folder owned by the deploying account. Nothing is shared; crew see a photo
// only through the API (step ⑥). DRIVE_FOLDER_ID is created and remembered on first use.
const FOLDER_NAME = 'HOGC Board Games: return photos (private)';

export function photoFolder(): GasFolder {
  const props = PropertiesService.getScriptProperties();
  const id = (props.getProperty('DRIVE_FOLDER_ID') ?? '').trim();
  if (id) return DriveApp.getFolderById(id);
  const folder = DriveApp.createFolder(FOLDER_NAME);
  props.setProperty('DRIVE_FOLDER_ID', folder.getId());
  return folder;
}

/** Saves a base64 JPEG (already checked by shared/returns.ts) and returns the Drive file id. */
export function savePhoto(base64: string, name: string): string {
  const blob = Utilities.newBlob(Utilities.base64Decode(base64), 'image/jpeg', name);
  return photoFolder().createFile(blob).getId();
}

/** A stored return photo as base64 (the caller has checked the id belongs to a return attempt). */
export function readPhoto(fileId: string): string {
  return Utilities.base64Encode(DriveApp.getFileById(fileId).getBlob().getBytes());
}
