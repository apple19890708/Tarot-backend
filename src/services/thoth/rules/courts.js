// 規則 T6：宮廷牌（v30 3-3-3、3-7）。列出子元素性格與黃道範圍；
// 本命旬落在宮廷牌的範圍裡時標出「可能是你自己」，否則讀成某一種人或態度。
// 公主沒有黃道範圍，管的是象限（D7）：本命旬落在象限裡只算最低優先的連結（birthMatch: 'quadrant'）。
const { inRange } = require('../../../data/thoth/astrology')

const COURT_RANKS = ['knight', 'queen', 'prince', 'princess']

// 本命旬（含交界日的相鄰旬）的中點黃經
function birthPoints(birth) {
  if (!birth) return []
  return [
    { decan: birth.decan, viaAlt: false },
    ...(birth.alt === null || birth.alt === undefined ? [] : [{ decan: birth.alt, viaAlt: true }]),
  ].map((x) => ({ ...x, longitude: x.decan * 10 + 5 }))
}

function analyzeCourts({ items, birth = null }) {
  const points = birthPoints(birth)
  const courts = items
    .filter((item) => COURT_RANKS.includes(item.card.rank))
    .map((item) => {
      const card = item.card
      const a = card.astrology
      const hit = points.find((p) => inRange(p.longitude, a.from, a.to))
      return {
        index: item.index,
        rank: card.rank,
        suit: card.suit,
        suitElement: card.subElement.suitElement,
        rankElement: card.subElement.rankElement,
        sign: a.kind === 'span' ? a.sign : null,
        quadrant: a.kind === 'quadrant' ? a.quadrant : null,
        from: a.from,
        to: a.to,
        birthMatch: hit ? (a.kind === 'span' ? 'span' : 'quadrant') : null,
        viaAlt: hit ? hit.viaAlt : false,
      }
    })
  if (courts.length === 0) return null
  return { courts, youIndexes: courts.filter((c) => c.birthMatch === 'span').map((c) => c.index) }
}

module.exports = { analyzeCourts, birthPoints, COURT_RANKS }
