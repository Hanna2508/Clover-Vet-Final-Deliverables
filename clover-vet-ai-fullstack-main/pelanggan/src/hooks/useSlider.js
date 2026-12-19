import { useState, useEffect, useCallback, useRef } from 'react'

const SWIPE_THRESHOLD = 50

function useSlider(total, autoPlay = 5000, initialIndex = 0) {
    const [index, setIndex] = useState(initialIndex)
    const [paused, setPaused] = useState(false)
    const [dragging, setDragging] = useState(false)
    const [dragOffset, setDragOffset] = useState(0)

    const startX = useRef(0)
    const offset = useRef(0)
    const moved = useRef(false)

    const next = useCallback(() => {
        setIndex((i) => (i + 1) % total)
    }, [total])

    const prev = useCallback(() => {
        setIndex((i) => (i - 1 + total) % total)
    }, [total])

    useEffect(() => {
        if (!autoPlay || paused || dragging || total <= 1) return
        const timer = setInterval(next, autoPlay)
        return () => clearInterval(timer)
    }, [autoPlay, paused, dragging, total, next, index])

    const onPointerDown = (e) => {
        if (e.button !== 0) return
        startX.current = e.clientX
        offset.current = 0
        moved.current = false
        setDragging(true)
    }

    const onPointerMove = (e) => {
        if (!dragging) return
        const dx = e.clientX - startX.current

        if (!moved.current && Math.abs(dx) > 5) {
            moved.current = true
            e.currentTarget.setPointerCapture(e.pointerId)
        }

        if (moved.current) {
            offset.current = dx
            setDragOffset(dx)
        }
    }

    const endDrag = () => {
        if (!dragging) return
        if (offset.current <= -SWIPE_THRESHOLD) next()
        else if (offset.current >= SWIPE_THRESHOLD) prev()
        offset.current = 0
        setDragOffset(0)
        setDragging(false)
    }

    const onClickCapture = (e) => {
        if (moved.current) {
            e.preventDefault()
            e.stopPropagation()
            moved.current = false
        }
    }

    return {
        index,
        goTo: setIndex,
        next,
        prev,
        pause: () => setPaused(true),
        resume: () => setPaused(false),
        dragging,
        dragOffset,
        dragHandlers: {
            onPointerDown,
            onPointerMove,
            onPointerUp: endDrag,
            onPointerCancel: endDrag,
            onPointerLeave: endDrag,
            onClickCapture,
        },
    }
}

export default useSlider