import { groupPhotoUrl } from '../../lib/api/groupPhotos'
import { usePhotoUrl } from '../../lib/kept/usePhotoUrl'

/** A group's stored photo: undefined while it loads, null without one (then its initials). */
export const useGroupPhoto = (path: string | null) => usePhotoUrl(groupPhotoUrl, path)
