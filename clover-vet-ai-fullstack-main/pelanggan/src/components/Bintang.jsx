import { FaStar, FaRegStar } from 'react-icons/fa'
import './Bintang.css'

function Bintang({ nilai, maks = 5 }) {
    return (
        <div className='bintang' aria-label={`Rating ${nilai} dari ${maks}`}>
            {Array.from({ length: maks }).map((_, i) =>
                i < nilai ? <FaStar key={i} /> : <FaRegStar key={i} />
            )}
        </div>
    )
}

export default Bintang