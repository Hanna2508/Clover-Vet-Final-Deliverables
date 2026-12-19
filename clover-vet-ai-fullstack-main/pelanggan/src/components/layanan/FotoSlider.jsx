import useSlider from "../../hooks/useSlider";
import SliderDots from "../SliderDots";
import { getPosition } from "../../utils/slider";

function FotoSlider({ images, alt }) {
    const { index, goTo, pause, resume, dragging, dragHandlers } = useSlider(images.length)

    return (
        <>
            <div 
                className={`foto-stage ${dragging ? 'dragging' : ''}`}
                onMouseEnter={pause}
                onMouseLeave={resume}
                {...dragHandlers}
            >
                {images.map((src, i) => (
                    <div
                        key={i}
                        className={`foto-item ${getPosition(i, index, images.length)}`}
                        onClick={() => goTo(i)}
                    >
                        <img src={src} alt={`${alt} ${i + 1}`} />
                    </div>
                ))}
            </div>

            <SliderDots total={images.length} active={index} onChange={goTo} />
        </>
    )
}

export default FotoSlider