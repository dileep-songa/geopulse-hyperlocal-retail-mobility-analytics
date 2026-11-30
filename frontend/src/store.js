/**
 * Redux Store Configuration for GeoPulse Analytics.
 * Mounts the official Kepler.gl reducer and enhances middleware.
 */

import { createStore, combineReducers, applyMiddleware } from 'redux';
import { keplerGlReducer, enhanceReduxMiddleware } from '@kepler.gl/reducers';

// Customize initial kepler.gl UI state (close welcome modal, clean initial canvas)
const customizedKeplerGlReducer = keplerGlReducer.initialState({
  uiState: {
    readOnly: false,
    currentModal: null,
  },
});

const rootReducer = combineReducers({
  keplerGl: customizedKeplerGlReducer,
});

// Configure official Kepler.gl tasks middleware
const middlewares = enhanceReduxMiddleware([]);

export const store = createStore(rootReducer, {}, applyMiddleware(...middlewares));
export default store;
