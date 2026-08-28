import React, { useRef, useState, useMemo } from 'react';
import type { EventData } from '../types';

interface TimelineScrubberProps {
  events: EventData[];
  getScrollContainer: () => HTMLElement | null;
  isActiveView: boolean;
  headerOffset?: number;
}

export const TimelineScrubber: React.FC<TimelineScrubberProps> = ({ 
  events, 
  getScrollContainer, 
  isActiveView,
  headerOffset = 80
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [tooltipText, setTooltipText] = useState('');
  const [tooltipY, setTooltipY] = useState(0);
  
  // Drag state refs
  const dragState = useRef({
    startY: 0,
    startX: 0,
    startTimeMs: 0,
    rectHeight: 0,
    rectTop: 0,
  });

  const parsedEvents = useMemo(() => {
    return events
      .map(ev => {
        const dStr = ev.date;
        const tStr = ev.startTime || '12:00';
        const d = new Date(`${dStr}T${tStr}`);
        return {
          id: ev.id,
          timeMs: isNaN(d.getTime()) ? new Date(dStr).getTime() : d.getTime(),
          dateStr: dStr
        };
      })
      .filter(ev => !isNaN(ev.timeMs))
      .sort((a, b) => b.timeMs - a.timeMs); // Newest first (top)
  }, [events]);

  const { minTime, maxTime, timeRange } = useMemo(() => {
    if (parsedEvents.length === 0) return { minTime: 0, maxTime: 0, timeRange: 0 };
    const maxT = parsedEvents[0].timeMs;
    const minT = parsedEvents[parsedEvents.length - 1].timeMs;
    return { minTime: minT, maxTime: maxT, timeRange: maxT - minT };
  }, [parsedEvents]);

  const updateScrollAndTooltip = (timeMs: number, clientY: number) => {
    if (parsedEvents.length === 0) return;
    
    // Clamp time
    const clampedTime = Math.max(minTime, Math.min(maxTime, timeMs));
    
    // Find closest event
    let closestEvent = parsedEvents[0];
    let minDiff = Infinity;
    for (const ev of parsedEvents) {
      const diff = Math.abs(ev.timeMs - clampedTime);
      if (diff < minDiff) {
        minDiff = diff;
        closestEvent = ev;
      }
    }

    // Format date for tooltip
    try {
      const d = new Date(closestEvent.timeMs);
      const formatted = d.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
      setTooltipText(formatted.charAt(0).toUpperCase() + formatted.slice(1));
    } catch {
      setTooltipText('');
    }
    
    setTooltipY(clientY);

    // Scroll to event
    const scrollContainer = getScrollContainer();
    if (scrollContainer) {
      const targetEl = document.querySelector(`[data-event-id="${closestEvent.id}"]`) as HTMLElement;
      if (targetEl) {
        const containerRect = scrollContainer.getBoundingClientRect();
        const targetRect = targetEl.getBoundingClientRect();
        const relativeTop = targetRect.top - containerRect.top + scrollContainer.scrollTop;
        scrollContainer.scrollTo({ top: relativeTop - headerOffset, behavior: 'auto' });
      }
    }
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (timeRange === 0 || !containerRef.current) return;
    
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    
    const rect = containerRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
    const startTimeMs = maxTime - ratio * timeRange;
    
    dragState.current = {
      startY: e.clientY,
      startX: e.clientX,
      startTimeMs,
      rectHeight: rect.height,
      rectTop: rect.top
    };

    updateScrollAndTooltip(startTimeMs, e.clientY);
    window.dispatchEvent(new CustomEvent('tour-scrubber-used'));
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (timeRange === 0 || !containerRef.current) return;

    if (isDragging) {
      const deltaY = e.clientY - dragState.current.startY;
      const deltaX = dragState.current.startX - e.clientX; // Positive when moving left
      
      const msPerPixel = timeRange / dragState.current.rectHeight;
      const precisionFactor = deltaX > 0 ? 1 + deltaX / 50 : 1;
      const effectiveMsPerPixel = msPerPixel / precisionFactor;
      
      const currentTimeMs = dragState.current.startTimeMs - deltaY * effectiveMsPerPixel;
      updateScrollAndTooltip(currentTimeMs, e.clientY);
      window.dispatchEvent(new CustomEvent('tour-scrubber-used'));
    } else if (isHovered) {
      const rect = containerRef.current.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (e.clientY - rect.top) / rect.height));
      const hoverTimeMs = maxTime - ratio * timeRange;
      
      let closestEvent = parsedEvents[0];
      let minDiff = Infinity;
      for (const ev of parsedEvents) {
        const diff = Math.abs(ev.timeMs - hoverTimeMs);
        if (diff < minDiff) {
          minDiff = diff;
          closestEvent = ev;
        }
      }
      
      if (closestEvent) {
        try {
          const d = new Date(closestEvent.timeMs);
          const formatted = d.toLocaleDateString('fr-FR', { month: 'short', year: 'numeric' });
          setTooltipText(formatted.charAt(0).toUpperCase() + formatted.slice(1));
        } catch {
          setTooltipText('');
        }
      }
      setTooltipY(e.clientY);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    setIsDragging(false);
    e.currentTarget.releasePointerCapture(e.pointerId);
  };

  if (!isActiveView || parsedEvents.length < 2) return null;

  return (
    <div
      id="timeline-scrubber"
      ref={containerRef}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onPointerEnter={() => setIsHovered(true)}
      onPointerLeave={() => { setIsHovered(false); setIsDragging(false); }}
      style={{
        position: 'fixed',
        top: '80px',
        bottom: '80px',
        right: '0px',
        width: '32px',
        zIndex: 1000,
        touchAction: 'none',
        display: 'flex',
        justifyContent: 'flex-end',
        cursor: 'ns-resize'
      }}
    >
      <div style={{
        width: isHovered || isDragging ? '4px' : '2px',
        height: '100%',
        backgroundColor: isHovered || isDragging ? 'rgba(229, 9, 20, 0.8)' : 'rgba(255, 255, 255, 0.15)',
        borderRadius: '4px',
        transition: 'width 0.2s, background-color 0.2s',
        marginRight: '2px'
      }} />

      {(isHovered || isDragging) && tooltipText && (
        <div style={{
          position: 'fixed',
          right: '36px',
          top: tooltipY,
          transform: 'translateY(-50%)',
          backgroundColor: 'rgba(20, 20, 20, 0.95)',
          color: '#fff',
          padding: '4px 10px',
          borderRadius: '8px',
          fontSize: '0.8rem',
          fontWeight: 'bold',
          pointerEvents: 'none',
          whiteSpace: 'nowrap',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          boxShadow: '0 4px 12px rgba(0,0,0,0.5)',
          opacity: 1,
          transition: 'top 0.05s linear'
        }}>
          {tooltipText}
        </div>
      )}
    </div>
  );
};
