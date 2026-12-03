import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { motionDuration } from "../../features/motion/motionSystem";

type Landscape = { src: string; filter?: string };
const imageKey = ({ src, filter }: Landscape) => `${src}|${filter ?? ""}`;

export function WeatherLandscape({
  src,
  filter,
  paused,
  onReveal,
}: Landscape & {
  paused: boolean;
  onReveal: () => void;
}) {
  const [current, setCurrent] = useState<Landscape>({ src, filter });
  const [incoming, setIncoming] = useState<Landscape>();
  const [failed, setFailed] = useState<string>();
  const incomingImage = useRef<HTMLImageElement>(null);
  const requested = useRef(imageKey({ src, filter }));
  const reveal = useRef(onReveal);
  const key = imageKey({ src, filter });

  useLayoutEffect(() => {
    reveal.current = onReveal;
    requested.current = key;
    if (key === imageKey(current) && !incoming) onReveal();
  }, [current, incoming, key, onReveal]);

  useEffect(() => {
    if (!incoming && key !== imageKey(current) && key !== failed) {
      setIncoming({ src, filter });
    }
  }, [current, failed, filter, incoming, key, src]);

  useEffect(() => {
    const image = incomingImage.current;
    if (!incoming || !image) return;
    let cancelled = false;
    let fade: Animation | undefined;

    void image
      .decode()
      .then(async () => {
        if (cancelled) return;
        if (requested.current !== imageKey(incoming)) {
          setIncoming(undefined);
          return;
        }
        // Start the live palette and the decoded window fade in the same frame.
        flushSync(() => reveal.current());
        if (!paused) {
          // Keep the previous landscape opaque until the decoded replacement covers it.
          fade = image.animate([{ opacity: 0 }, { opacity: 1 }], {
            duration: motionDuration.relaxed * 1000,
            easing: "cubic-bezier(0.4, 0, 0.2, 1)",
            fill: "both",
          });
          await fade.finished;
        }
        if (cancelled) return;
        setCurrent(incoming);
        setIncoming(undefined);
        setFailed(undefined);
      })
      .catch(() => {
        if (cancelled) return;
        setFailed(imageKey(incoming));
        setIncoming(undefined);
        if (requested.current === imageKey(incoming)) reveal.current();
      });

    return () => {
      cancelled = true;
      fade?.cancel();
    };
  }, [incoming, paused]);

  return (
    <>
      {(incoming ? [current, incoming] : [current]).map((image, index) => (
        <img
          key={imageKey(image)}
          ref={index === 1 ? incomingImage : undefined}
          className="weather-landscape"
          data-incoming={index === 1 || undefined}
          src={image.src}
          style={{ filter: image.filter, opacity: index === 1 ? 0 : 1 }}
          alt=""
          aria-hidden="true"
          draggable={false}
        />
      ))}
    </>
  );
}
