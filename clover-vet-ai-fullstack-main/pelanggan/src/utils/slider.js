export function getSlot(i, active, total) {
    const offset = (i - active + total) % total
    if (offset === 0) return 0
    if (offset === 1 )return 1
    if (offset === total - 1)return -1
    return -2
}

export function getPosition(i, active, total) {
    const slot = getSlot(i, active, total)
    if (slot === 0) return 'center'
    if (slot === 1) return 'right'
    if (slot === -1) return 'left'
    return 'hidden'
}