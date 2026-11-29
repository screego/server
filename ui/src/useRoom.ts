import React from 'react';

import {Role} from './api';
import {AnnotationOp} from './annotate';
import {ICEServer, IncomingMessage, Notice, OutgoingMessage, PauseMode, RoomInfo} from './message';
import {loadSettings, resolveCodecPlaceholder} from './settings';
import {urlWithSlash} from './url';

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected' | 'denied';

export interface ClientStream {
    id: string;
    peer_id: string;
    stream: MediaStream;
}

export interface RoomState {
    status: ConnectionStatus;
    error?: string;
    info?: RoomInfo;
    hostStream?: MediaStream;
    clientStreams: ClientStream[];
}

export interface UseRoom {
    state: RoomState;
    share: () => Promise<void>;
    stopShare: () => void;
    setName: (name: string) => void;
    send: (message: OutgoingMessage) => void;
    /** Freezes the displays or makes them black ('' continues); no new picture is sent meanwhile. */
    pause: (mode: PauseMode | '') => void;
}

export interface UseRoomOptions {
    /** Presenter code (role share) or display key (role view). */
    secret?: string;
    onNotice?: (notice: Notice) => void;
    onShareError?: (error: 'unsupported' | string) => void;
    /** Drawings from presenters (displays only). */
    onAnnotation?: (user: string, op: AnnotationOp) => void;
}

/** Close reasons with this prefix mean: wrong code/key or session ended; don't reconnect. */
const AUTH_PREFIX = 'auth: ';

const RECONNECT_DELAY = 3000;

// All media is relayed through the RoomCast TURN server ('relay'), so a
// connection only works when both peers can reach the server on the network.
const hostSession = async ({
    sid,
    ice,
    send,
    done,
    stream,
}: {
    sid: string;
    ice: ICEServer[];
    send: (e: OutgoingMessage) => void;
    done: () => void;
    stream: MediaStream;
}): Promise<RTCPeerConnection> => {
    const peer = new RTCPeerConnection({iceTransportPolicy: 'relay', iceServers: ice});
    peer.onicecandidate = (event) => {
        if (!event.candidate) {
            return;
        }
        send({type: 'hostice', payload: {sid: sid, value: event.candidate}});
    };

    peer.onconnectionstatechange = (event) => {
        console.log('host change', event);
        if (peer.connectionState === 'closed' || peer.connectionState === 'failed') {
            peer.close();
            done();
        }
    };

    stream.getTracks().forEach((track) => peer.addTrack(track, stream));

    const preferCodec = resolveCodecPlaceholder(loadSettings().preferCodec);
    if (preferCodec) {
        const transceiver = peer
            .getTransceivers()
            .find((t) => t.sender && t.sender.track === stream.getVideoTracks()[0]);

        if (!!transceiver && 'setCodecPreferences' in transceiver) {
            const exactMatch: RTCRtpCodec[] = [];
            const mimeMatch: RTCRtpCodec[] = [];
            const others: RTCRtpCodec[] = [];

            RTCRtpReceiver.getCapabilities('video')?.codecs.forEach((codec) => {
                if (codec.mimeType === preferCodec.mimeType) {
                    if (codec.sdpFmtpLine === preferCodec.sdpFmtpLine) {
                        exactMatch.push(codec);
                    } else {
                        mimeMatch.push(codec);
                    }
                } else {
                    others.push(codec);
                }
            });

            const sortedCodecs = [...exactMatch, ...mimeMatch, ...others];

            console.log('Setting codec preferences', sortedCodecs);
            transceiver.setCodecPreferences(sortedCodecs);
        }
    }

    const hostOffer = await peer.createOffer({offerToReceiveVideo: true});
    await peer.setLocalDescription(hostOffer);
    send({type: 'hostoffer', payload: {value: hostOffer, sid: sid}});

    return peer;
};

const clientSession = async ({
    sid,
    ice,
    send,
    done,
    onTrack,
}: {
    sid: string;
    ice: ICEServer[];
    send: (e: OutgoingMessage) => void;
    onTrack: (s: MediaStream) => void;
    done: () => void;
}): Promise<RTCPeerConnection> => {
    const peer = new RTCPeerConnection({iceTransportPolicy: 'relay', iceServers: ice});
    peer.onicecandidate = (event) => {
        if (!event.candidate) {
            return;
        }
        send({type: 'clientice', payload: {sid: sid, value: event.candidate}});
    };
    peer.onconnectionstatechange = (event) => {
        console.log('client change', event);
        if (peer.connectionState === 'closed' || peer.connectionState === 'failed') {
            peer.close();
            done();
        }
    };

    let notified = false;
    const stream = new MediaStream();
    peer.ontrack = (event) => {
        stream.addTrack(event.track);
        if (!notified) {
            notified = true;
            onTrack(stream);
        }
    };

    return peer;
};

export const useRoom = (roomId: string, role: Role, options: UseRoomOptions = {}): UseRoom => {
    const {secret} = options;
    const callbacks = React.useRef(options);
    callbacks.current = options;
    const conn = React.useRef<WebSocket | undefined>(undefined);
    const host = React.useRef<Record<string, RTCPeerConnection>>({});
    const client = React.useRef<Record<string, RTCPeerConnection>>({});
    const stream = React.useRef<MediaStream | undefined>(undefined);
    /** True once the server confirmed that we are sharing. */
    const confirmedStreaming = React.useRef(false);
    const [state, setState] = React.useState<RoomState>({
        status: 'connecting',
        clientStreams: [],
    });

    const send = React.useCallback((message: OutgoingMessage) => {
        const ws = conn.current;
        if (ws?.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(message));
        }
    }, []);

    const stopLocalStream = React.useCallback(() => {
        Object.values(host.current).forEach((peer) => peer.close());
        host.current = {};
        stream.current?.getTracks().forEach((track) => track.stop());
        stream.current = undefined;
    }, []);

    React.useEffect(() => {
        let closed = false;
        let retry: number | undefined;

        const removeClientStream = (sid: string) =>
            setState((current) => ({
                ...current,
                clientStreams: current.clientStreams.filter(({id}) => id !== sid),
            }));

        const connect = () => {
            setState((current) => ({...current, status: 'connecting'}));
            const ws = new WebSocket(urlWithSlash.replace('http', 'ws') + 'stream');
            conn.current = ws;

            ws.onopen = () => {
                ws.send(
                    JSON.stringify({
                        type: 'join',
                        payload: {
                            id: roomId,
                            role,
                            username: loadSettings().name,
                            ...(role === 'share' ? {code: secret} : {key: secret}),
                        },
                    } satisfies OutgoingMessage)
                );
            };

            ws.onmessage = (data) => {
                const event: IncomingMessage = JSON.parse(data.data);
                switch (event.type) {
                    case 'room': {
                        // The server can end our share (e.g. when we hand over our spot).
                        const streaming = !!event.payload.users.find((u) => u.you)?.streaming;
                        if (confirmedStreaming.current && !streaming && stream.current) {
                            stopLocalStream();
                        }
                        confirmedStreaming.current = streaming;
                        setState((current) => ({
                            ...current,
                            status: 'connected',
                            error: undefined,
                            info: event.payload,
                            hostStream: stream.current,
                        }));
                        return;
                    }
                    case 'hostsession':
                        if (!stream.current) {
                            return;
                        }
                        void hostSession({
                            sid: event.payload.id,
                            stream: stream.current,
                            ice: event.payload.iceServers,
                            send,
                            done: () => delete host.current[event.payload.id],
                        }).then((peer) => {
                            host.current[event.payload.id] = peer;
                        });
                        return;
                    case 'clientsession': {
                        const {id: sid, peer} = event.payload;
                        void clientSession({
                            sid,
                            send,
                            ice: event.payload.iceServers,
                            done: () => {
                                delete client.current[sid];
                                removeClientStream(sid);
                            },
                            onTrack: (clientStream) =>
                                setState((current) => ({
                                    ...current,
                                    clientStreams: [
                                        ...current.clientStreams,
                                        {id: sid, stream: clientStream, peer_id: peer},
                                    ],
                                })),
                        }).then((p) => (client.current[sid] = p));
                        return;
                    }
                    case 'clientice':
                        void host.current[event.payload.sid]?.addIceCandidate(event.payload.value);
                        return;
                    case 'clientanswer':
                        void host.current[event.payload.sid]?.setRemoteDescription(
                            event.payload.value
                        );
                        return;
                    case 'hostoffer':
                        void (async () => {
                            const peer = client.current[event.payload.sid];
                            if (!peer) {
                                return;
                            }
                            await peer.setRemoteDescription(event.payload.value);
                            const answer = await peer.createAnswer();
                            await peer.setLocalDescription(answer);
                            send({
                                type: 'clientanswer',
                                payload: {sid: event.payload.sid, value: answer},
                            });
                        })();
                        return;
                    case 'hostice':
                        void client.current[event.payload.sid]?.addIceCandidate(
                            event.payload.value
                        );
                        return;
                    case 'notice':
                        if (event.payload.key === 'share-full') {
                            // The server refused our share; release the screen capture.
                            stopLocalStream();
                            setState((current) => ({...current, hostStream: undefined}));
                        }
                        callbacks.current.onNotice?.(event.payload);
                        return;
                    case 'annotation': {
                        const {user, ...op} = event.payload;
                        callbacks.current.onAnnotation?.(user, op);
                        return;
                    }
                    case 'endshare':
                        client.current[event.payload]?.close();
                        host.current[event.payload]?.close();
                        delete client.current[event.payload];
                        delete host.current[event.payload];
                        removeClientStream(event.payload);
                        return;
                }
            };

            ws.onclose = (event) => {
                // Ignore a stale socket that closes after a newer one was opened.
                if (conn.current !== ws) {
                    return;
                }
                conn.current = undefined;
                confirmedStreaming.current = false;
                Object.values(client.current).forEach((peer) => peer.close());
                client.current = {};
                stopLocalStream();
                const denied = event.reason.startsWith(AUTH_PREFIX);
                setState((current) => ({
                    ...current,
                    status: denied ? 'denied' : 'disconnected',
                    error: denied
                        ? event.reason.slice(AUTH_PREFIX.length)
                        : event.reason || undefined,
                    hostStream: undefined,
                    clientStreams: [],
                }));
                if (!closed && !denied) {
                    retry = window.setTimeout(connect, RECONNECT_DELAY);
                }
            };
        };

        connect();
        return () => {
            closed = true;
            window.clearTimeout(retry);
            conn.current?.close(1000, 'leaving');
        };
    }, [roomId, role, secret, send, stopLocalStream]);

    const stopShare = React.useCallback(() => {
        stopLocalStream();
        send({type: 'stopshare', payload: {}});
        setState((current) => ({...current, hostStream: undefined}));
    }, [send, stopLocalStream]);

    const share = React.useCallback(async () => {
        if (typeof navigator.mediaDevices?.getDisplayMedia !== 'function') {
            callbacks.current.onShareError?.('unsupported');
            return;
        }
        try {
            const {framerate, width, height} = loadSettings();
            stream.current = await navigator.mediaDevices.getDisplayMedia({
                video: {
                    frameRate: framerate,
                    ...(width > 0 && {width: {max: width}}),
                    ...(height > 0 && {height: {max: height}}),
                },
                audio: {
                    echoCancellation: false,
                    autoGainControl: false,
                    noiseSuppression: false,
                },
            });
        } catch (e) {
            if ((e as DOMException)?.name !== 'NotAllowedError') {
                callbacks.current.onShareError?.(String(e));
            }
            return;
        }

        stream.current.getVideoTracks()[0]?.addEventListener('ended', () => stopShare());
        setState((current) => ({...current, hostStream: stream.current}));
        send({type: 'share', payload: {}});
    }, [send, stopShare]);

    const setName = React.useCallback(
        (name: string) => send({type: 'name', payload: {username: name}}),
        [send]
    );

    const pause = React.useCallback(
        (mode: PauseMode | '') => {
            const tracks = stream.current?.getTracks() ?? [];
            if (mode) {
                // Tell the displays first (a frozen display keeps the last picture), then stop sending.
                send({type: 'pause', payload: {mode}});
                window.setTimeout(() => tracks.forEach((track) => (track.enabled = false)), 300);
            } else {
                tracks.forEach((track) => (track.enabled = true));
                // Give the first new frames a moment before the displays show them again.
                window.setTimeout(() => send({type: 'pause', payload: {mode: ''}}), 250);
            }
        },
        [send]
    );

    return {state, share, stopShare, setName, send, pause};
};
