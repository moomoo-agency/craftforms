/**
 * Extension points of the admin screens.
 *
 * Each admin bundle carries its own copy of React (webpack.config.js, adminConfig). A
 * script that adds to one of these screens (tabs, panels, columns) must render with
 * that same copy, so the bundle puts it on window.craftformsAdminRuntime together with
 * a small registry. Additions register before the screen mounts (the screens mount on
 * DOMContentLoaded; scripts printed after the bundle have run by then), and screens
 * read them with useAdminExtensions(), which also picks up later registrations.
 *
 *   window.craftformsAdminRuntime.registerAdminExtension( slot, item )
 *
 * Slots and their items are documented where each screen reads them.
 *
 * Import this module first in every admin entry.
 */
import * as React from 'react';
import * as ReactDOM from 'react-dom';
import * as ReactDOMClient from 'react-dom/client';
import * as jsxRuntime from 'react/jsx-runtime';
// Only what extensions use from @wordpress/element (React's own API plus these): the
// whole package would keep its unused parts (serialize, …) in every admin bundle.
import { createRoot, createPortal, createInterpolateElement } from '@wordpress/element';

const element = { ...React, createRoot, createPortal, createInterpolateElement };

/**
 * The page's runtime, created by the first bundle that loads (one admin bundle per
 * page, so in practice the only one).
 */
function runtime() {
    if (!window.craftformsAdminRuntime) {
        window.craftformsAdminRuntime = { React, ReactDOM, ReactDOMClient, jsxRuntime, element, slots: {}, listeners: [] };
        window.craftformsAdminRuntime.registerAdminExtension = registerAdminExtension;
    }
    return window.craftformsAdminRuntime;
}

runtime();

/**
 * Adds an item to a slot.
 *
 * @param {string} slot Slot name, e.g. 'settings.tabs'.
 * @param {Object} item What the slot expects.
 */
export function registerAdminExtension(slot, item) {
    const rt = runtime();
    rt.slots[slot] = [...(rt.slots[slot] || []), item];
    rt.listeners.forEach((listener) => listener(slot));
}

/**
 * The items registered for a slot, in registration order.
 *
 * @param {string} slot
 * @return {Object[]}
 */
export function getAdminExtensions(slot) {
    return runtime().slots[slot] || [];
}

/**
 * Runs a value through the functions registered for a slot, in order: for slots that
 * adjust something the screen computes (each item is `( value, ...args ) => value`).
 *
 * @param {string} slot
 * @param {*}      value
 * @param {...*}   args
 * @return {*}
 */
export function applyAdminFilters(slot, value, ...args) {
    return getAdminExtensions(slot).reduce((current, filter) => (typeof filter === 'function' ? filter(current, ...args) : current), value);
}

/**
 * getAdminExtensions() for a component: re-renders when the slot gets an item.
 *
 * @param {string} slot
 * @return {Object[]}
 */
export function useAdminExtensions(slot) {
    const [items, setItems] = element.useState(() => getAdminExtensions(slot));
    element.useEffect(() => {
        const rt = runtime();
        const listener = (changed) => changed === slot && setItems(getAdminExtensions(slot));
        rt.listeners.push(listener);
        setItems(getAdminExtensions(slot));
        return () => {
            rt.listeners = rt.listeners.filter((l) => l !== listener);
        };
    }, [slot]);
    return items;
}

/**
 * Renders every item of a slot that is a component (`item.component`), with the
 * given props. For slots that are plain places on a screen.
 */
export function AdminExtensionSlot({ slot, ...props }) {
    const items = useAdminExtensions(slot);
    return items.map((item, i) => {
        const Component = item.component;
        return Component ? <Component key={item.id || i} {...props} /> : null;
    });
}
