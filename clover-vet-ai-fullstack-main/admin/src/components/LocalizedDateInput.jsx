import { FiCalendar } from 'react-icons/fi'
import { formatTanggalInput } from '../utils/format'
import './LocalizedDateInput.css'

export default function LocalizedDateInput({
    className = '',
    value,
    min,
    required = false,
    onChange,
    ariaLabel,
}) {
    return (
        <span className={`localized-date-input ${className} ${value ? '' : 'is-empty'}`}>
            <FiCalendar aria-hidden="true" />
            <span className="localized-date-display">{formatTanggalInput(value)}</span>
            <input
                type="date"
                lang="id-ID"
                value={value}
                min={min}
                required={required}
                onChange={(event) => onChange(event.target.value)}
                onClick={(event) => {
                    if (typeof event.currentTarget.showPicker === 'function') {
                        event.preventDefault()
                        event.currentTarget.showPicker()
                    }
                }}
                aria-label={ariaLabel}
            />
        </span>
    )
}
