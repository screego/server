import React from 'react';
import ReactDOM from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/inter';
import './global.css';
import {Button, StyledEngineProvider} from '@mui/material';
import {SnackbarProvider, closeSnackbar} from 'notistack';
import {App} from './App';

ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode>
        <StyledEngineProvider injectFirst>
            <SnackbarProvider
                maxSnack={3}
                anchorOrigin={{vertical: 'top', horizontal: 'right'}}
                action={(key) => (
                    <Button onClick={() => closeSnackbar(key)} size="small" color="inherit">
                        Sluiten
                    </Button>
                )}
            >
                <App />
            </SnackbarProvider>
        </StyledEngineProvider>
    </React.StrictMode>
);
