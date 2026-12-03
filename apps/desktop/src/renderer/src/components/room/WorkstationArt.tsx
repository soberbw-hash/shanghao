import workstationAsset from "../../assets/scenes/shanghao-room/workstation.png";
import { RoomFestivalDesk } from "./RoomFestivalDecor";

export const WorkstationArt = ({
  className = "",
  festivalDecor = false,
}: {
  className?: string;
  festivalDecor?: boolean;
}) => {
  return (
    <>
      <img
        src={workstationAsset}
        className={className}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      {festivalDecor && <RoomFestivalDesk />}
    </>
  );
};
