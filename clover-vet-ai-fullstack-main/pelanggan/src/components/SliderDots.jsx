import './SliderDots.css'

function SliderDots({ total, active, onChange }) {
    return (
        <div className="slider-dots">
            {Array.from({ length: total }).map((_, i) => (
                <button
                    key={i}
                    className={`slider-dot ${i === active ? 'active' : ''}`}
                    onClick={() => onChange(i)}
                    aria-label={`Slide ${i + 1}`}
                />
            ))}
        </div>
    )
}

export default SliderDots