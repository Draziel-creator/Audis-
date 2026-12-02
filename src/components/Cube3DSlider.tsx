import React, { useState, useRef, useEffect } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

interface Cube3DSliderProps {
  images: string[];
  title?: string;
}

export const Cube3DSlider: React.FC<Cube3DSliderProps> = ({ images, title }) => {
  const validImages = images && images.length > 0 
    ? images 
    : ['https://images.unsplash.com/photo-1523240795612-9a054b0db644?w=800&auto=format&fit=crop&q=80'];

  const [currentIndex, setCurrentIndex] = useState(0);
  const [containerWidth, setContainerWidth] = useState(400);
  const [interactionNonce, setInteractionNonce] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const startXRef = useRef(0);
  const currentDeltaRef = useRef(0);
  const isDraggingRef = useRef(false);

  // Measure container width for exact 3D translateZ depth (half width)
  useEffect(() => {
    const updateWidth = () => {
      if (containerRef.current) {
        setContainerWidth(containerRef.current.offsetWidth);
      }
    };
    updateWidth();
    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  const total = validImages.length;
  const halfWidth = containerWidth / 2;

  useEffect(() => {
    setCurrentIndex(0);
  }, [images?.join('|')]);

  // Auto-advance every 5 seconds in infinite loop (resets timer after user interaction)
  useEffect(() => {
    if (total <= 1) return;
    const autoTimer = setInterval(() => {
      if (!isDraggingRef.current) {
        setCurrentIndex((prev) => (prev + 1) % total);
      }
    }, 5000);
    return () => clearInterval(autoTimer);
  }, [total, interactionNonce]);

  const handleNext = () => {
    if (total <= 1) return;
    setCurrentIndex((prev) => (prev + 1) % total);
    setInteractionNonce((n) => n + 1);
  };

  const handlePrev = () => {
    if (total <= 1) return;
    setCurrentIndex((prev) => (prev - 1 + total) % total);
    setInteractionNonce((n) => n + 1);
  };

  // Touch handlers for 3D swipe gesture
  const handleTouchStart = (e: React.TouchEvent) => {
    if (total <= 1) return;
    startXRef.current = e.touches[0].clientX;
    currentDeltaRef.current = 0;
    isDraggingRef.current = true;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!isDraggingRef.current) return;
    const diff = e.touches[0].clientX - startXRef.current;
    currentDeltaRef.current = diff;
  };

  const handleTouchEnd = () => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    if (currentDeltaRef.current < -40) {
      handleNext();
    } else if (currentDeltaRef.current > 40) {
      handlePrev();
    }
  };

  // Mouse drag handlers for desktop support
  const handleMouseDown = (e: React.MouseEvent) => {
    if (total <= 1) return;
    startXRef.current = e.clientX;
    currentDeltaRef.current = 0;
    isDraggingRef.current = true;
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDraggingRef.current) return;
    currentDeltaRef.current = e.clientX - startXRef.current;
  };

  const handleMouseUp = () => {
    if (!isDraggingRef.current) return;
    isDraggingRef.current = false;
    if (currentDeltaRef.current < -40) {
      handleNext();
    } else if (currentDeltaRef.current > 40) {
      handlePrev();
    }
  };

  return (
    <div 
      ref={containerRef}
      className="audis-media-overlay relative w-full aspect-[4/3] overflow-hidden select-none bg-zinc-950"
      style={{ perspective: '1200px' }}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
    >
      {/* 3D Rotating Cube Container */}
      <div
        className="w-full h-full relative"
        style={{
          transformStyle: 'preserve-3d',
          transform: `translateZ(-${halfWidth}px) rotateY(-${currentIndex * 90}deg)`,
          transition: 'transform 0.65s cubic-bezier(0.25, 1, 0.45, 1)'
        }}
      >
        {validImages.map((imgUrl, idx) => {
          // Calculate angle for this face
          const angle = idx * 90;

          return (
            <div
              key={idx}
              className="absolute inset-0 w-full h-full bg-zinc-950 overflow-hidden shadow-2xl backface-hidden"
              style={{
                transform: `rotateY(${angle}deg) translateZ(${halfWidth}px)`,
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden'
              }}
            >
              {/* Sharp HD image face — 100% unobstructed in front regardless of active color theme */}
              <img
                src={imgUrl}
                alt={`${title || 'Service'} - Vue ${idx + 1}`}
                className="relative z-10 w-full h-full object-cover"
                loading="lazy"
              />
            </div>
          );
        })}
      </div>

      {/* Left Navigation Arrow */}
      {total > 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handlePrev();
          }}
          className="absolute left-2.5 top-1/2 -translate-y-1/2 z-30 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 active:scale-90 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer shadow-lg"
          aria-label="Image précédente"
        >
          <ChevronLeft size={18} />
        </button>
      )}

      {/* Right Navigation Arrow */}
      {total > 1 && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleNext();
          }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 z-30 w-8 h-8 rounded-full bg-black/60 hover:bg-black/80 active:scale-90 backdrop-blur-md border border-white/15 text-white flex items-center justify-center transition-all cursor-pointer shadow-lg"
          aria-label="Image suivante"
        >
          <ChevronRight size={18} />
        </button>
      )}

      {/* Bottom Cube Dot Indicators */}
      {total > 1 && (
        <div className="absolute bottom-6 left-0 right-0 z-30 flex items-center justify-center gap-1.5 pointer-events-none">
          {validImages.map((_, idx) => (
            <span
              key={idx}
              className={`rounded-full transition-all duration-300 ${
                idx === currentIndex 
                  ? 'w-5 h-1.5 bg-blue-400 shadow-[0_0_8px_rgba(96,165,250,0.8)]' 
                  : 'w-1.5 h-1.5 bg-white/40'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
};

export default Cube3DSlider;
