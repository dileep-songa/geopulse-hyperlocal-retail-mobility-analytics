/**
 * Redux Store Configuration for GeoPulse Analytics.
 * Mounts the official Kepler.gl reducer with token-free Carto DarkMatter basemap
 * defaults and an automatic no_map fallback when basemap style loading fails.
 */

import { createStore, combineReducers, applyMiddleware } from 'redux';
import {
  keplerGlReducer,
  enhanceReduxMiddleware,
  mapStyleUpdaters,
} from '@kepler.gl/reducers';
import { ActionTypes } from '@kepler.gl/actions';
import {
  GEOPULSE_BASEMAP_STYLE_ID,
  GEOPULSE_BASEMAP_FALLBACK_ID,
} from './utils/mapHelpers.js';

const customizedKeplerGlReducer = keplerGlReducer.initialState({
  uiState: {
    readOnly: false,
    currentModal: null,
    activeSidePanel: null,
  },
  mapStyle: {
    styleType: GEOPULSE_BASEMAP_STYLE_ID,
  },
});

export function createGeoPulseKeplerReducer() {
  return (state, action) => {
    const nextState = customizedKeplerGlReducer(state, action);
    if (action?.type === ActionTypes.LOAD_MAP_STYLE_ERR && nextState) {
      const updated = { ...nextState };
      for (const mapId of Object.keys(updated)) {
        if (updated[mapId]?.mapStyle) {
          updated[mapId] = {
            ...updated[mapId],
            mapStyle: mapStyleUpdaters.mapStyleChangeUpdater(
              updated[mapId].mapStyle,
              { payload: { styleType: GEOPULSE_BASEMAP_FALLBACK_ID } }
            ),
          };
        }
      }
      return updated;
    }
    return nextState;
  };
}

export function createGeoPulseStore() {
  const rootReducer = combineReducers({
    keplerGl: createGeoPulseKeplerReducer(),
  });
  const middlewares = enhanceReduxMiddleware([]);
  return createStore(rootReducer, {}, applyMiddleware(...middlewares));
}

export const store = createGeoPulseStore();
export default store;
