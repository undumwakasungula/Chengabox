import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

interface PeopleData {
  first_names: string[];
  last_names: string[];
}

interface PhoneData {
  airtel: string[];
  tnm: string[];
}

interface LocationData {
  regions: Array<{ name: string; districts: string[] }>;
}

export interface FakePerson {
  id: string;
  first_name: string;
  last_name: string;
  national_id: string;
  fake: true;
}

export interface FakePhone {
  phone: string;
  network: "airtel" | "tnm";
  fake: true;
}

const dataDirectory = fileURLToPath(
  new URL("../../src/testdata/data/", import.meta.url)
);

function readData<T>(filename: string): T {
  const contents = fs.readFileSync(path.join(dataDirectory, filename), "utf8");
  return JSON.parse(contents) as T;
}

export function generatePeople(count: number, seed: number): FakePerson[] {
  const data = readData<PeopleData>("people.json");
  const random = createRandom(seed);

  return Array.from({ length: count }, (_unused, index) => {
    const serial = String(index + 1).padStart(4, "0");
    return {
      id: `fake_person_${seed}_${serial}`,
      first_name: choose(data.first_names, random),
      last_name: choose(data.last_names, random),
      national_id: `FAKE-NID-${String(seed).padStart(6, "0")}-${serial}`,
      fake: true,
    };
  });
}

export function generatePhones(
  count: number,
  seed: number,
  network?: "airtel" | "tnm"
): FakePhone[] {
  const data = readData<PhoneData>("phones.json");
  const random = createRandom(seed);
  const networks: Array<"airtel" | "tnm"> = network ? [network] : ["airtel", "tnm"];
  const candidates = shuffle(
    networks.flatMap((selectedNetwork) => data[selectedNetwork].map((phone) => ({
      phone,
      network: selectedNetwork,
      fake: true as const,
    }))),
    random
  );

  return Array.from({ length: count }, (_unused, index) => candidates[index % candidates.length]);
}

export function getLocations(): LocationData {
  return readData<LocationData>("locations.json");
}

function choose<T>(values: T[], random: () => number): T {
  return values[Math.floor(random() * values.length)];
}

function shuffle<T>(values: T[], random: () => number): T[] {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}

function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6D2B79F5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}
