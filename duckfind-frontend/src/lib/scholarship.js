// Labels for the scholarship fields (they match the backend's study levels and funding types)
export const LEVELS = ['bachelors', 'masters', 'phd']
export const levelLabels = { bachelors: "Bachelor's", masters: "Master's", phd: 'PhD' }
export const fundingLabels = { full: 'Fully funded', partial: 'Partial funding' }

// Scholarships you can use in any country are stored as studying "Anywhere"
export const ANYWHERE = 'Anywhere'

// ["United Kingdom", "Ireland"] -> "United Kingdom or Ireland"
export function studyInLabel(places) {
  if (places.includes(ANYWHERE)) return 'Anywhere you choose'
  if (places.length <= 1) return places.join('')
  return places.slice(0, -1).join(', ') + ' or ' + places[places.length - 1]
}
