/** Pitstop's eight categories, as *_partner_categories.sql puts them in the table (D86). */
export interface CategoryRow {
  slug: string
  name: Record<string, string>
  icon: string
  cover_path: string | null
  position: number
  hidden: boolean
  osm_kind: string | null
}

const row = (
  position: number,
  slug: string,
  [en, lv, ru]: [string, string, string],
  icon: string,
  osm = false,
): CategoryRow => ({
  slug,
  name: { en, lv, ru },
  icon,
  cover_path: null,
  position,
  hidden: false,
  osm_kind: osm ? slug : null,
})

export const categoryRows = (): CategoryRow[] => [
  row(1, 'eat', ['Places to eat', 'Kur paēst', 'Где поесть'], 'cup', true),
  row(2, 'stay', ['Places to stay', 'Kur pārnakšņot', 'Где переночевать'], 'moon', true),
  row(3, 'school', ['Moto schools', 'Moto skolas', 'Мотошколы'], 'helmet'),
  row(4, 'instructor', ['Instructors', 'Instruktori', 'Инструкторы'], 'user'),
  row(5, 'shop', ['Shops', 'Veikali', 'Магазины'], 'ticket', true),
  row(6, 'rent', ['Rent', 'Noma', 'Прокат'], 'moto', true),
  row(7, 'service', ['Service', 'Moto serviss', 'Мотосервис'], 'wrench', true),
  row(8, 'tow', ['Bike evacuation', 'Motociklu evakuācija', 'Эвакуация мотоциклов'], 'phone'),
]
