import { RoadArt } from '../../components/art/RoadArt'
import type { IconName } from '../../components/icons/iconNames'
import { partnerLogoUrl } from '../../lib/api/partners'

/** A partner's or a category's cover (D86, D87); without one, artwork with the category's icon. */
export function Cover({
  path,
  icon,
}: {
  path: string | null | undefined
  icon: string | undefined
}) {
  return path ? (
    <img src={partnerLogoUrl(path)} alt="" />
  ) : (
    <RoadArt icon={icon as IconName | undefined} />
  )
}
