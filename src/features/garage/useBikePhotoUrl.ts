import { bikePhotoUrl } from '../../lib/api/garage'
import { usePhotoUrl } from '../../lib/kept/usePhotoUrl'

/** The address to show a bike photo at: undefined while it loads, null without a photo. */
export const useBikePhotoUrl = (path: string | null) => usePhotoUrl(bikePhotoUrl, path)
