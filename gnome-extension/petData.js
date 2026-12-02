import GLib from 'gi://GLib';

export const MAX_PETS = 6;

const BUNDLED_PACKS = [
    {
        id: 'cat',
        name: 'Mochi',
        species: 'Cat',
        frameWidth: 32,
        frameHeight: 32,
        defaultScale: 3,
        walkSpeed: 95,
        canClimb: true,
        treat: 'fish',
        treatLabel: 'Fish Treat',
        accentColor: '#f2994a',
        defaultBreed: 'ginger',
        breeds: [
            {id: 'ginger', name: 'Ginger Tabby', swatch: '#f2994a', accentColor: '#f2994a', relPath: ['pets', 'cat', 'variants', 'ginger.png']},
            {id: 'tuxedo', name: 'Tuxedo', swatch: '#383a44', accentColor: '#da4e60', relPath: ['pets', 'cat', 'variants', 'tuxedo.png']},
            {id: 'calico', name: 'Calico', swatch: '#ec863a', accentColor: '#a672d4', relPath: ['pets', 'cat', 'variants', 'calico.png']},
            {id: 'siamese', name: 'Siamese', swatch: '#eee0ca', accentColor: '#58b6f0', relPath: ['pets', 'cat', 'variants', 'siamese.png']},
            {id: 'russian_blue', name: 'Russian Blue', swatch: '#8090a4', accentColor: '#89b4fa', relPath: ['pets', 'cat', 'variants', 'russian_blue.png']},
            {id: 'snow', name: 'Snow White', swatch: '#f4f6fc', accentColor: '#ec82a6', relPath: ['pets', 'cat', 'variants', 'snow.png']},
        ],
        animations: {
            idle: {row: 0, frames: 4, fps: 4},
            walk: {row: 1, frames: 4, fps: 8},
            sit: {row: 2, frames: 4, fps: 3},
            sleep: {row: 3, frames: 4, fps: 2},
            happy: {row: 4, frames: 4, fps: 8},
            eat: {row: 5, frames: 4, fps: 6},
            drag: {row: 6, frames: 4, fps: 8},
            climb: {row: 7, frames: 4, fps: 7},
            jump: {row: 8, frames: 4, fps: 8},
            fall: {row: 9, frames: 4, fps: 8},
        },
        phrases: {
            pet: ['purrr~', 'nyaa~', '*kneads paws*', 'more headpats!'],
            feed: ['munch munch!', 'yummy fish!', 'nom nom~'],
            sleep: ['zzz...', '*soft purr*', 'nap time~'],
            wake: ['*big stretch*', 'mrrrow?', 'ready to explore!'],
            drag: ['mrooow?!', 'put me down!', 'wheee~!'],
            climb: ['climbin\'~', 'high ground!', 'parkour~'],
            ledge: ['nice view up here~', 'cozy perch!', '*tail dangles*'],
            hungry: ['meow... hungry!', 'fish please?'],
        },
    },
    {
        id: 'dog',
        name: 'Biscuit',
        species: 'Dog',
        frameWidth: 32,
        frameHeight: 32,
        defaultScale: 3,
        walkSpeed: 115,
        canClimb: false,
        treat: 'bone',
        treatLabel: 'Crunchy Bone',
        accentColor: '#e89e48',
        defaultBreed: 'shiba',
        breeds: [
            {id: 'shiba', name: 'Shiba Inu', swatch: '#e89e48', accentColor: '#e89e48', relPath: ['pets', 'dog', 'variants', 'shiba.png']},
            {id: 'husky', name: 'Siberian Husky', swatch: '#7a8696', accentColor: '#6accff', relPath: ['pets', 'dog', 'variants', 'husky.png']},
            {id: 'black_shiba', name: 'Black & Tan', swatch: '#3a3840', accentColor: '#d49a3a', relPath: ['pets', 'dog', 'variants', 'black_shiba.png']},
            {id: 'golden', name: 'Golden Retriever', swatch: '#ecba62', accentColor: '#ecba62', relPath: ['pets', 'dog', 'variants', 'golden.png']},
            {id: 'dalmatian', name: 'Dalmatian', swatch: '#f8f9fc', accentColor: '#e44e5c', relPath: ['pets', 'dog', 'variants', 'dalmatian.png']},
            {id: 'corgi', name: 'Tricolor Corgi', swatch: '#e29448', accentColor: '#5c8ee8', relPath: ['pets', 'dog', 'variants', 'corgi.png']},
        ],
        animations: {
            idle: {row: 0, frames: 4, fps: 5},
            walk: {row: 1, frames: 4, fps: 9},
            sit: {row: 2, frames: 4, fps: 4},
            sleep: {row: 3, frames: 4, fps: 2},
            happy: {row: 4, frames: 4, fps: 9},
            eat: {row: 5, frames: 4, fps: 7},
            drag: {row: 6, frames: 4, fps: 8},
            jump: {row: 7, frames: 4, fps: 9},
            fall: {row: 8, frames: 4, fps: 8},
        },
        phrases: {
            pet: ['arf!', '*tail wagging*', 'good pup!', 'boop!'],
            feed: ['cronch cronch!', 'best treat ever!', 'woof! yummy!'],
            sleep: ['zzz...', '*tiny snore*', 'dreaming of bones~'],
            wake: ['*shake shake*', 'arf! let\'s play!', 'zoomies time!'],
            drag: ['bork?!', 'air swimming!', 'whoaaa!'],
            hungry: ['woof... snacks?', '*puppy eyes*'],
        },
    },
];

export function discoverPacks(extensionPath) {
    return BUNDLED_PACKS.map(pack => {
        const breeds = pack.breeds.map(b => ({
            id: b.id,
            name: b.name,
            swatch: b.swatch,
            accentColor: b.accentColor,
            spritePath: GLib.build_filenamev([extensionPath, ...b.relPath]),
        }));
        const defaultBreedObj = breeds.find(b => b.id === pack.defaultBreed) || breeds[0];

        return {
            id: pack.id,
            name: pack.name,
            species: pack.species,
            frameWidth: pack.frameWidth,
            frameHeight: pack.frameHeight,
            defaultScale: pack.defaultScale,
            walkSpeed: pack.walkSpeed,
            canClimb: pack.canClimb,
            treat: pack.treat,
            treatLabel: pack.treatLabel,
            treatPath: GLib.build_filenamev([extensionPath, 'assets', `${pack.treat}.png`]),
            accentColor: pack.accentColor,
            spritePath: defaultBreedObj.spritePath,
            defaultBreed: pack.defaultBreed,
            breeds,
            animations: {...pack.animations},
            phrases: pack.phrases,
        };
    });
}

export function makeDefaultPet(packId = 'cat', overrides = {}) {
    const scaleRaw = Number(overrides.spriteScale);
    const spriteScale = Number.isFinite(scaleRaw) ? Math.max(2, Math.min(5, Math.round(scaleRaw))) : 3;
    const clampStat = (val, fallback) => {
        const n = Number(val);
        return Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : fallback;
    };

    return {
        packId: String(packId || 'cat'),
        breedId: typeof overrides.breedId === 'string' ? overrides.breedId : '',
        customName: typeof overrides.customName === 'string' ? overrides.customName : '',
        spriteScale,
        stayPut: Boolean(overrides.stayPut),
        alwaysOnTop: overrides.alwaysOnTop === true,
        climbEdges: overrides.climbEdges !== false,
        jumpWidgets: overrides.jumpWidgets !== false,
        hunger: clampStat(overrides.hunger, 85),
        happiness: clampStat(overrides.happiness, 88),
        energy: clampStat(overrides.energy, 92),
    };
}

export function parsePetsConfig(rawJson) {
    let parsed = null;
    if (typeof rawJson === 'string' && rawJson.trim().length > 0) {
        try {
            parsed = JSON.parse(rawJson);
        } catch (e) {
            console.error(`Desktop Pet Companion: invalid pets-json config: ${e.message}`);
            parsed = null;
        }
    }

    const result = [];
    const seenPacks = new Set();
    if (Array.isArray(parsed)) {
        for (const item of parsed) {
            if (!item || typeof item !== 'object')
                continue;
            const pid = String(item.packId || 'cat');
            if (seenPacks.has(pid))
                continue;
            seenPacks.add(pid);
            result.push(makeDefaultPet(pid, item));
            if (result.length >= MAX_PETS)
                break;
        }
    }

    if (result.length === 0)
        result.push(makeDefaultPet('cat', {breedId: 'ginger'}));

    return result;
}

export function serializePetsConfig(pets) {
    const clean = [];
    const seen = new Set();
    for (const pet of (Array.isArray(pets) ? pets : [])) {
        if (!pet || typeof pet !== 'object')
            continue;
        const pid = String(pet.packId || 'cat');
        if (seen.has(pid))
            continue;
        seen.add(pid);
        clean.push(makeDefaultPet(pid, pet));
        if (clean.length >= MAX_PETS)
            break;
    }
    if (clean.length === 0)
        clean.push(makeDefaultPet('cat', {breedId: 'ginger'}));
    return JSON.stringify(clean);
}
