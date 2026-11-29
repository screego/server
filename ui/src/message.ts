import {Role} from './api';
import {AnnotationOp} from './annotate';

type Typed<Base, Type extends string> = {type: Type; payload: Base};

export interface StringMessage {
    message: string;
}

export interface P2PSession {
    id: string;
    peer: string;
    iceServers: ICEServer[];
}

export interface ICEServer {
    urls: string[];
    credential: string;
    username: string;
}

export interface QueueEntry {
    id: string;
    name: string;
    position?: number;
    granted?: boolean;
}

export interface DisplayState {
    volume: number;
    muted: boolean;
    spotlight?: string;
}

export interface RoomInfo {
    id: string;
    maxStreams: number;
    users: RoomUser[];
    queue: QueueEntry[];
    display: DisplayState;
    /** Only sent to room displays. */
    code?: string;
}

export interface Notice {
    level: 'info' | 'success' | 'warning';
    key: string;
    name?: string;
}

export interface RoomUser {
    id: string;
    name: string;
    role: Role;
    streaming: boolean;
    /** Set while the presenter paused the share. */
    paused?: PauseMode;
    you: boolean;
}

export type PauseMode = 'freeze' | 'black';

export interface P2PMessage<T> {
    sid: string;
    value: T;
}

export type Room = Typed<RoomInfo, 'room'>;
export type Error = Typed<StringMessage, 'Error'>;
export type HostSession = Typed<P2PSession, 'hostsession'>;
export type Name = Typed<{username: string}, 'name'>;
export type ClientSession = Typed<P2PSession, 'clientsession'>;
export type HostICECandidate = Typed<P2PMessage<RTCIceCandidate>, 'hostice'>;
export type ClientICECandidate = Typed<P2PMessage<RTCIceCandidate>, 'clientice'>;
export type HostOffer = Typed<P2PMessage<RTCSessionDescriptionInit>, 'hostoffer'>;
export type ClientAnswer = Typed<P2PMessage<RTCSessionDescriptionInit>, 'clientanswer'>;
export type StartSharing = Typed<{}, 'share'>;
export type StopShare = Typed<{}, 'stopshare'>;
export type JoinRoom = Typed<
    {id: string; role: Role; username?: string; code?: string; key?: string},
    'join'
>;
export type NoticeMessage = Typed<Notice, 'notice'>;
export type RequestShare = Typed<{}, 'requestshare'>;
export type CancelRequest = Typed<{}, 'cancelrequest'>;
export type DeclineRequest = Typed<{id: string}, 'declinerequest'>;
export type Handover = Typed<{id: string}, 'handover'>;
export type DisplayControl = Typed<
    {volume?: number; muted?: boolean; spotlight?: string},
    'displaycontrol'
>;
export type EndShare = Typed<string, 'endshare'>;
export type Annotate = Typed<AnnotationOp, 'annotate'>;
export type Pause = Typed<{mode: PauseMode | ''}, 'pause'>;
export type Annotation = Typed<AnnotationOp & {user: string}, 'annotation'>;

export type IncomingMessage =
    | Room
    | Error
    | HostSession
    | ClientSession
    | HostICECandidate
    | ClientICECandidate
    | HostOffer
    | EndShare
    | NoticeMessage
    | Annotation
    | ClientAnswer;

export type OutgoingMessage =
    | Name
    | JoinRoom
    | HostICECandidate
    | ClientICECandidate
    | HostOffer
    | StopShare
    | ClientAnswer
    | StartSharing
    | RequestShare
    | CancelRequest
    | DeclineRequest
    | Handover
    | Annotate
    | Pause
    | DisplayControl;
