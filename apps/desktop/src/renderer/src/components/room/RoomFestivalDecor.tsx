import type { CSSProperties } from "react";
import { useRoomFestival } from "../../hooks/useRoomFestival";
import {
  festivalArt,
  festivalFloorContacts,
  festivalPropFootprint,
  festivalProps,
  regionalFestivalArt,
} from "../../features/voice-scene/roomFestivalArt";
import { festivalScenes } from "../../features/voice-scene/roomFestivalScenes";
import type { RoomFestival } from "../../features/voice-scene/roomFestivals";
import type { WeatherVisualTheme } from "../../features/weather/weatherTheme";
import "./RoomFestivalDecor.css";
import "./RoomFestivalSky.css";

export function RoomFestivalDecor({
  location,
}: {
  location: "room" | "shelf" | "window" | "desk";
}) {
  const festival = useRoomFestival();
  if (!festival) return null;
  const [, accent, lightPosition] = festivalScenes[festival];
  const props = festivalProps[festival];

  return (
    <>
      {location === "room" && (
        <span
          className="room-festival-ambient"
          data-festival={festival}
          data-origin={lightPosition}
          style={{ "--festival-accent": accent } as CSSProperties}
          aria-hidden="true"
        >
          <span className="room-festival-window-spill" />
        </span>
      )}
      {props.map(([asset, mount, x, y, width, light]) => {
        if ((mount === "floor" || mount === "wall" ? "room" : mount) !== location) return null;
        const suspended = mount === "wall";
        const [inset, center, footprint] = festivalPropFootprint[asset] ?? [0, 50, 55];
        return (
          <span
            key={`${asset}-${x}-${y}`}
            className={`room-festival-prop is-${mount}`}
            data-festival={festival}
            data-prop={asset}
            data-light={light}
            data-suspended={suspended || undefined}
            style={
              {
                "--prop-x": `${x}%`,
                "--prop-y": `${y}%`,
                "--prop-width": `${width}%`,
                "--prop-foot-inset": `${inset}%`,
                "--prop-foot-center": `${center}%`,
                "--prop-foot-width": `${footprint}%`,
                "--festival-accent": accent,
              } as CSSProperties
            }
            aria-hidden="true"
          >
            {!suspended && <span className="room-festival-contact" />}
            {mount === "floor" &&
              festivalFloorContacts[asset]?.map(([rise, center, width]) => (
                <span
                  key={center}
                  className="room-festival-contact is-secondary"
                  style={{ bottom: `${rise}%`, left: `${center}%`, width: `${width}%` }}
                />
              ))}
            {asset === "spring-lanterns" ? (
              ["outer-left", "inner-left", "inner-right", "outer-right"].map((position) => (
                <img
                  key={position}
                  data-lantern={position}
                  src={festivalArt[asset]}
                  alt=""
                  draggable={false}
                />
              ))
            ) : (
              <img src={festivalArt[asset]} alt="" draggable={false} />
            )}
          </span>
        );
      })}
    </>
  );
}

export function RoomFestivalDesk() {
  return <RoomFestivalDecor location="desk" />;
}

const regionalWindowAssets: Partial<Record<RoomFestival, keyof typeof regionalFestivalArt>> = {
  "torch-festival": "yi-torches",
  shonton: "shonton-race",
  "miao-new-year": "miao-village",
};

export function RoomFestivalSky({
  festival,
  theme,
  moonTransmission,
}: {
  festival: RoomFestival;
  theme: WeatherVisualTheme;
  moonTransmission: number;
}) {
  const [, accent, , detail] = festivalScenes[festival];
  const clearNight = moonTransmission > 0;
  const showMoon = clearNight && festival === "mid-autumn";
  const eventArt =
    regionalWindowAssets[festival] ??
    (festival === "qingming" && theme.phase !== "night" && !theme.hasRain && !theme.hasFog
      ? "qingming-kite"
      : undefined) ??
    (festival === "dragon-head" && !theme.hasRain && !theme.hasFog ? "dragon-head" : undefined) ??
    (showMoon ? "jade-rabbit" : undefined) ??
    (clearNight && festival === "qixi" ? "qixi" : undefined) ??
    (clearNight && festival === "new-year" ? "fireworks" : undefined);
  return (
    <span
      className="room-festival-window-scene"
      data-festival-window={festival}
      data-phase={theme.phase}
      style={{ "--festival-accent": accent } as CSSProperties}
      aria-hidden="true"
    >
      {detail !== "none" && (
        <span className="room-festival-window-detail" data-motif={detail}>
          {Array.from({ length: detail === "lanterns" ? 4 : 7 }, (_, index) => (
            <i key={index} style={{ "--detail-index": index } as CSSProperties} />
          ))}
        </span>
      )}
      {showMoon && (
        <span className="room-festival-mid-autumn-moon" style={{ opacity: moonTransmission }} />
      )}
      {eventArt && (
        <img
          className={`room-festival-sky is-${eventArt}`}
          src={festivalArt[eventArt]}
          alt=""
          draggable={false}
        />
      )}
      {eventArt === "fireworks" && (
        <img
          className="room-festival-sky is-fireworks is-distant"
          src={festivalArt.fireworks}
          alt=""
          draggable={false}
        />
      )}
    </span>
  );
}
