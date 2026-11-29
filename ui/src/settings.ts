import type {Translate} from './i18n';

export const CodecBestQuality: PreferredCodec = {mimeType: 'BEST_QUALITY'};
export const CodecDefault: PreferredCodec = {mimeType: 'DEFAULT'};

export const codecName = (mimeType: string, t: Translate): string => {
    switch (mimeType) {
        case CodecBestQuality.mimeType:
            return t('quality.best');
        case CodecDefault.mimeType:
            return t('quality.default');
        default:
            return mimeType;
    }
};

export const resolveCodecPlaceholder = (
    codec: PreferredCodec | undefined
): PreferredCodec | undefined => {
    switch (codec?.mimeType) {
        case CodecBestQuality.mimeType:
            return {
                mimeType: 'video/VP9',
                sdpFmtpLine: 'profile-id=2',
            };
        case CodecDefault.mimeType:
            return undefined;
        default:
            return codec;
    }
};

export interface Settings {
    name?: string;
    preferCodec?: PreferredCodec;
    framerate: number;
    width: number;
    height: number;
}
export interface PreferredCodec {
    mimeType: string;
    sdpFmtpLine?: string;
}

const SettingsKey = 'roomcastSettings';

export const loadSettings = (): Settings => {
    const settings: Partial<Settings> = JSON.parse(localStorage.getItem(SettingsKey) ?? '{}') ?? {};

    const defaults: Settings = {
        framerate: 30,
        width: 0,
        height: 0,
    };

    if (settings && typeof settings === 'object') {
        return {
            name: settings.name?.toString(),
            framerate: settings.framerate ?? defaults.framerate,
            preferCodec: settings.preferCodec ?? CodecDefault,
            width: settings.width ?? defaults.width,
            height: settings.height ?? defaults.height,
        };
    }
    return defaults;
};

export const saveSettings = (settings: Settings): void => {
    localStorage.setItem(SettingsKey, JSON.stringify(settings));
};
