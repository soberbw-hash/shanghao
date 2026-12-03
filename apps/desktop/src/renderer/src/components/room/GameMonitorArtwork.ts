import type { GameSessionActivity, LeagueMode } from "@private-voice/shared";

import eldenRingArtwork from "../../assets/games/monitor-artwork/elden-ring.webp";
import arenaBreakoutArtwork from "../../assets/games/monitor-artwork/arena-breakout.webp";
import starRailArtwork from "../../assets/games/monitor-artwork/star-rail.webp";
import rainbowSixArtwork from "../../assets/games/monitor-artwork/rainbow-six.webp";
import crossfireArtwork from "../../assets/games/monitor-artwork/crossfire.webp";
import dungeonFighterArtwork from "../../assets/games/monitor-artwork/dungeon-fighter.webp";
import monsterHunterArtwork from "../../assets/games/monitor-artwork/monster-hunter.webp";
import hadesArtwork from "../../assets/games/monitor-artwork/hades.webp";
import wukongArtwork from "../../assets/games/monitor-artwork/wukong.webp";
import overcookedArtwork from "../../assets/games/monitor-artwork/overcooked.webp";
import palworldArtwork from "../../assets/games/monitor-artwork/palworld.webp";
import redDeadArtwork from "../../assets/games/monitor-artwork/red-dead.webp";
import rocketLeagueArtwork from "../../assets/games/monitor-artwork/rocket-league.webp";
import forzaHorizonArtwork from "../../assets/games/monitor-artwork/forza-horizon.webp";
import bladeSoulArtwork from "../../assets/games/monitor-artwork/blade-soul.webp";
import helldiversArtwork from "../../assets/games/monitor-artwork/helldivers.webp";
import pubgArtwork from "../../assets/games/monitor-artwork/pubg.webp";
import zenlessArtwork from "../../assets/games/monitor-artwork/zenless.webp";
import deadByDaylightArtwork from "../../assets/games/monitor-artwork/dead-by-daylight.webp";
import littlePeopleArtwork from "../../assets/games/monitor-artwork/little-people.webp";
import hearthstoneArtwork from "../../assets/games/monitor-artwork/hearthstone.webp";
import rocoWorldArtwork from "../../assets/games/monitor-artwork/roco-world.webp";
import marvelRivalsArtwork from "../../assets/games/monitor-artwork/marvel-rivals.webp";
import wutheringWavesArtwork from "../../assets/games/monitor-artwork/wuthering-waves.webp";
import destinyArtwork from "../../assets/games/monitor-artwork/destiny.webp";
import lostArkArtwork from "../../assets/games/monitor-artwork/lost-ark.webp";
import worldOfWarcraftArtwork from "../../assets/games/monitor-artwork/world-of-warcraft.webp";
import nizhanArtwork from "../../assets/games/monitor-artwork/nizhan.webp";
import cyberpunkArtwork from "../../assets/games/monitor-artwork/cyberpunk.webp";
import deltaForceArtwork from "../../assets/games/monitor-artwork/delta-force.webp";
import slayTheSpireArtwork from "../../assets/games/monitor-artwork/slay-the-spire.webp";
import rustArtwork from "../../assets/games/monitor-artwork/rust.webp";
import lostCastleArtwork from "../../assets/games/monitor-artwork/lost-castle.webp";
import overwatchArtwork from "../../assets/games/monitor-artwork/overwatch.webp";
import itTakesTwoArtwork from "../../assets/games/monitor-artwork/it-takes-two.webp";
import tarislandArtwork from "../../assets/games/monitor-artwork/tarisland.webp";
import terrariaArtwork from "../../assets/games/monitor-artwork/terraria.webp";
import tarkovArtwork from "../../assets/games/monitor-artwork/tarkov.webp";
import kingdomRushArtwork from "../../assets/games/monitor-artwork/kingdom-rush.webp";
import honorOfKingsWorldArtwork from "../../assets/games/monitor-artwork/honor-of-kings-world.webp";
import minecraftArtwork from "../../assets/games/monitor-artwork/minecraft.webp";
import witcherArtwork from "../../assets/games/monitor-artwork/witcher.webp";
import valorantArtwork from "../../assets/games/monitor-artwork/valorant.webp";
import stardewArtwork from "../../assets/games/monitor-artwork/stardew.webp";
import whereWindsMeetArtwork from "../../assets/games/monitor-artwork/where-winds-meet.webp";
import theHiddenOnesArtwork from "../../assets/games/monitor-artwork/the-hidden-ones.webp";
import leagueArtwork from "../../assets/games/monitor-artwork/league.webp";
import leagueLobbyArtwork from "../../assets/games/monitor-artwork/league-lobby.webp";
import leagueSoloDuoArtwork from "../../assets/games/monitor-artwork/league-solo-duo.webp";
import leagueFlexArtwork from "../../assets/games/monitor-artwork/league-flex.webp";
import leagueAramArtwork from "../../assets/games/monitor-artwork/league-aram.webp";
import leagueUrfArtwork from "../../assets/games/monitor-artwork/league-urf.webp";
import leagueCustomArtwork from "../../assets/games/monitor-artwork/league-custom.webp";
import narakaArtwork from "../../assets/games/monitor-artwork/naraka.webp";
import genshinArtwork from "../../assets/games/monitor-artwork/genshin.webp";
import battlefieldArtwork from "../../assets/games/monitor-artwork/battlefield.webp";
import lethalCompanyArtwork from "../../assets/games/monitor-artwork/lethal-company.webp";
import theFinalsArtwork from "../../assets/games/monitor-artwork/the-finals.webp";
import apexArtwork from "../../assets/games/monitor-artwork/apex.webp";
import cs2Artwork from "../../assets/games/monitor-artwork/cs2.webp";
import dotaArtwork from "../../assets/games/monitor-artwork/dota.webp";
import fortniteArtwork from "../../assets/games/monitor-artwork/fortnite.webp";
import gtaVArtwork from "../../assets/games/monitor-artwork/gta-v.webp";
import kkPlatformArtwork from "../../assets/games/monitor-artwork/kk-platform.webp";
import repoArtwork from "../../assets/games/monitor-artwork/repo.webp";
import warframeArtwork from "../../assets/games/monitor-artwork/warframe.webp";
import peacekeeperArtwork from "../../assets/games/monitor-artwork/peacekeeper.webp";
import unknownArtwork from "../../assets/games/monitor-artwork/unknown.webp";
import forzaHorizon4Artwork from "../../assets/games/monitor-artwork/forza-horizon-4.webp";
import forzaHorizon6Artwork from "../../assets/games/monitor-artwork/forza-horizon-6.webp";
import honkaiImpact3Artwork from "../../assets/games/monitor-artwork/honkai-impact-3.webp";
import sevenDaysToDieArtwork from "../../assets/games/monitor-artwork/7-days-to-die.webp";
import dreamJourneyWestArtwork from "../../assets/games/monitor-artwork/dream-journey-west.webp";
import aimlabsArtwork from "../../assets/games/monitor-artwork/aimlabs.webp";
import groundedArtwork from "../../assets/games/monitor-artwork/grounded.webp";
import grounded2Artwork from "../../assets/games/monitor-artwork/grounded-2.webp";
import hollowKnightArtwork from "../../assets/games/monitor-artwork/hollow-knight.webp";
import silksongArtwork from "../../assets/games/monitor-artwork/silksong.webp";
import left4DeadArtwork from "../../assets/games/monitor-artwork/left-4-dead.webp";
import left4Dead2Artwork from "../../assets/games/monitor-artwork/left-4-dead-2.webp";
import peakArtwork from "../../assets/games/monitor-artwork/peak.webp";
import skyChildrenOfLightArtwork from "../../assets/games/monitor-artwork/sky-children-of-light.webp";
import bondFirstLightArtwork from "../../assets/games/monitor-artwork/007-first-light.webp";
import residentEvilRequiemArtwork from "../../assets/games/monitor-artwork/resident-evil-requiem.webp";
import phantomBladeZeroArtwork from "../../assets/games/monitor-artwork/phantom-blade-zero.webp";
import catalog from "../../assets/games/monitor-artwork/catalog.json";

const assets: Record<string, string> = {
  "elden-ring": eldenRingArtwork,
  "arena-breakout": arenaBreakoutArtwork,
  "star-rail": starRailArtwork,
  "rainbow-six": rainbowSixArtwork,
  crossfire: crossfireArtwork,
  "dungeon-fighter": dungeonFighterArtwork,
  "monster-hunter": monsterHunterArtwork,
  hades: hadesArtwork,
  wukong: wukongArtwork,
  overcooked: overcookedArtwork,
  palworld: palworldArtwork,
  "red-dead": redDeadArtwork,
  "rocket-league": rocketLeagueArtwork,
  "forza-horizon": forzaHorizonArtwork,
  "blade-soul": bladeSoulArtwork,
  helldivers: helldiversArtwork,
  pubg: pubgArtwork,
  zenless: zenlessArtwork,
  "dead-by-daylight": deadByDaylightArtwork,
  "little-people": littlePeopleArtwork,
  hearthstone: hearthstoneArtwork,
  "roco-world": rocoWorldArtwork,
  "marvel-rivals": marvelRivalsArtwork,
  "wuthering-waves": wutheringWavesArtwork,
  destiny: destinyArtwork,
  "lost-ark": lostArkArtwork,
  "world-of-warcraft": worldOfWarcraftArtwork,
  nizhan: nizhanArtwork,
  cyberpunk: cyberpunkArtwork,
  "delta-force": deltaForceArtwork,
  "slay-the-spire": slayTheSpireArtwork,
  rust: rustArtwork,
  "lost-castle": lostCastleArtwork,
  overwatch: overwatchArtwork,
  "it-takes-two": itTakesTwoArtwork,
  tarisland: tarislandArtwork,
  terraria: terrariaArtwork,
  tarkov: tarkovArtwork,
  "kingdom-rush": kingdomRushArtwork,
  "honor-of-kings-world": honorOfKingsWorldArtwork,
  minecraft: minecraftArtwork,
  witcher: witcherArtwork,
  valorant: valorantArtwork,
  stardew: stardewArtwork,
  "where-winds-meet": whereWindsMeetArtwork,
  "the-hidden-ones": theHiddenOnesArtwork,
  league: leagueArtwork,
  naraka: narakaArtwork,
  genshin: genshinArtwork,
  battlefield: battlefieldArtwork,
  "lethal-company": lethalCompanyArtwork,
  "the-finals": theFinalsArtwork,
  apex: apexArtwork,
  cs2: cs2Artwork,
  dota: dotaArtwork,
  fortnite: fortniteArtwork,
  "gta-v": gtaVArtwork,
  "kk-platform": kkPlatformArtwork,
  repo: repoArtwork,
  warframe: warframeArtwork,
  peacekeeper: peacekeeperArtwork,
  "forza-horizon-4": forzaHorizon4Artwork,
  "forza-horizon-6": forzaHorizon6Artwork,
  "honkai-impact-3": honkaiImpact3Artwork,
  "7-days-to-die": sevenDaysToDieArtwork,
  "dream-journey-west": dreamJourneyWestArtwork,
  aimlabs: aimlabsArtwork,
  grounded: groundedArtwork,
  "grounded-2": grounded2Artwork,
  "hollow-knight": hollowKnightArtwork,
  silksong: silksongArtwork,
  "left-4-dead": left4DeadArtwork,
  "left-4-dead-2": left4Dead2Artwork,
  peak: peakArtwork,
  "sky-children-of-light": skyChildrenOfLightArtwork,
  "007-first-light": bondFirstLightArtwork,
  "resident-evil-requiem": residentEvilRequiemArtwork,
  "phantom-blade-zero": phantomBladeZeroArtwork,
};

const gameIds = new Map(catalog.map(({ name, id }) => [name, id]));
const leagueModeArtwork: Partial<Record<LeagueMode, string>> = {
  排位赛: leagueSoloDuoArtwork,
  灵活排位: leagueFlexArtwork,
  大乱斗: leagueAramArtwork,
  无限火力: leagueUrfArtwork,
  自定义: leagueCustomArtwork,
};

export function getGameMonitorArtwork(gameName: string, leagueLobby?: GameSessionActivity): string {
  const id = gameIds.get(gameName);
  if (id === "league" && leagueLobby) {
    return (leagueLobby.mode && leagueModeArtwork[leagueLobby.mode]) || leagueLobbyArtwork;
  }
  return (id && assets[id]) || unknownArtwork;
}
