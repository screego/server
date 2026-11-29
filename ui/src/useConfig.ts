import React from 'react';
import {request, UIConfig} from './api';

export interface UseConfig {
    config?: UIConfig;
    error?: string;
    refetch: () => Promise<void>;
}

export const useConfig = (): UseConfig => {
    const [config, setConfig] = React.useState<UIConfig>();
    const [error, setError] = React.useState<string>();

    const refetch = React.useCallback(async () => {
        try {
            setConfig(await request<UIConfig>('config'));
            setError(undefined);
        } catch (e) {
            setError(String(e));
        }
    }, []);

    React.useEffect(() => {
        void refetch();
    }, [refetch]);

    return {config, error, refetch};
};
