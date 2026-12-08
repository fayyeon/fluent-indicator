import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Shell from 'gi://Shell';
import St from 'gi://St';

import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';

const OSD_TIMEOUT_MS = 1800;

export default class FluentIndicatorExtension extends Extension {
    enable() {
        this._settings = this.getSettings();
        this._interfaceSettings = new Gio.Settings({
            schema_id: 'org.gnome.desktop.interface',
        });

        this._hideTimeoutId = 0;
        this._state = {
            kind: 'volume',
            level: 0,
            maxLevel: 1,
        };

        this._buildOsd();
        this._syncThemeAndBlur();

        this._settingsSignalId = this._settings.connect(
            'changed::reduce-transparency', () => this._syncThemeAndBlur()
        );
        this._interfaceSignalId = this._interfaceSettings.connect(
            'changed::color-scheme', () => this._syncThemeAndBlur()
        );

        this._origShow = Main.osdWindowManager.show;
        this._origShowAll = Main.osdWindowManager.showAll;

        Main.osdWindowManager.show = (monitorIndex, icon, label, level, maxLevel) => {
            if (this._shouldHandleOsd(level)) {
                this._showFluentOsd(monitorIndex, icon, label, level, maxLevel);
                return;
            }
            this._origShow.call(Main.osdWindowManager, monitorIndex, icon, label, level, maxLevel);
        };

        Main.osdWindowManager.showAll = (icon, label, level, maxLevel) => {
            if (this._shouldHandleOsd(level)) {
                const idx = Main.layoutManager.primaryIndex;
                this._showFluentOsd(idx, icon, label, level, maxLevel);
                return;
            }
            this._origShowAll.call(Main.osdWindowManager, icon, label, level, maxLevel);
        };
    }

    _shouldHandleOsd(level) {
        return level !== null && level !== undefined && !Number.isNaN(Number(level));
    }

    _buildOsd() {
        this._card = new St.BoxLayout({
            style_class: 'fluent-indicator-card',
            y_align: Clutter.ActorAlign.CENTER,
            visible: false,
            reactive: false,
        });

        this._iconCanvas = new St.DrawingArea({
            style_class: 'fluent-indicator-icon',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._iconCanvas.connect('repaint', (area) => this._drawIcon(area));

        this._barCanvas = new St.DrawingArea({
            style_class: 'fluent-indicator-bar',
            y_align: Clutter.ActorAlign.CENTER,
        });
        this._barCanvas.connect('repaint', (area) => this._drawBar(area));

        this._valueLabel = new St.Label({
            style_class: 'fluent-indicator-value',
            text: '0',
            y_align: Clutter.ActorAlign.CENTER,
        });

        this._card.add_child(this._iconCanvas);
        this._card.add_child(this._barCanvas);
        this._card.add_child(this._valueLabel);

        Main.uiGroup.add_child(this._card);
    }

    _isDarkScheme() {
        return this._interfaceSettings?.get_string('color-scheme') === 'prefer-dark';
    }

    _syncThemeAndBlur() {
        if (!this._card)
            return;

        const isDark = this._isDarkScheme();
        const reduceTransparency = this._settings?.get_boolean('reduce-transparency') ?? false;

        this._card.remove_style_class_name('light');
        this._card.remove_style_class_name('dark');
        this._card.remove_style_class_name('opaque');
        this._card.add_style_class_name(isDark ? 'dark' : 'light');
        if (reduceTransparency)
            this._card.add_style_class_name('opaque');

        if (this._blurEffect) {
            this._card.remove_effect(this._blurEffect);
            this._blurEffect = null;
        }
        if (!reduceTransparency) {
            try {
                this._blurEffect = new Shell.BlurEffect({
                    mode: Shell.BlurEffectMode.BACKGROUND,
                    brightness: isDark ? 0.72 : 0.96,
                    radius: 28,
                });
                this._card.add_effect(this._blurEffect);
            } catch (_error) {
                this._blurEffect = null;
            }
        }

        this._iconCanvas?.queue_repaint();
        this._barCanvas?.queue_repaint();
    }

    _showFluentOsd(monitorIndex, icon, label, level, maxLevel) {
        const iconName = icon?.get_names?.()?.[0] ?? icon?.icon_name ?? icon?.to_string?.() ?? '';
        const isBrightness = /brightness|sun|clear/i.test(`${iconName} ${label ?? ''}`);
        const maxVal = Number(maxLevel) > 0 ? Number(maxLevel) : 1.0;
        const val = Math.max(0, Number(level) || 0);

        this._state = {
            kind: isBrightness ? 'brightness' : 'volume',
            level: val,
            maxLevel: maxVal,
        };

        this._valueLabel.text = `${Math.round(val * 100)}`;
        this._iconCanvas.queue_repaint();
        this._barCanvas.queue_repaint();

        const monitor = Main.layoutManager.monitors[monitorIndex] ?? Main.layoutManager.primaryMonitor;
        if (monitor) {
            const [, natW] = this._card.get_preferred_width(-1);
            const [, natH] = this._card.get_preferred_height(natW);
            const x = Math.round(monitor.x + (monitor.width - natW) / 2);
            const y = Math.round(monitor.y + monitor.height - natH - 56);
            this._card.set_position(x, y);
        }

        const reduceAnim = this._settings?.get_boolean('reduce-animations') ?? false;
        const wasVisible = this._card.visible;
        this._card.remove_all_transitions();
        if (this._animIdleId) {
            GLib.source_remove(this._animIdleId);
            this._animIdleId = 0;
        }

        if (!wasVisible) {
            if (reduceAnim) {
                this._card.opacity = 255;
                this._card.translation_y = 0;
                this._card.show();
            } else {
                this._card.opacity = 0;
                this._card.translation_y = 24;
                this._card.show();
                this._animIdleId = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
                    this._animIdleId = 0;
                    if (this._card && this._card.visible) {
                        this._card.ease({
                            opacity: 255,
                            translation_y: 0,
                            duration: 200,
                            mode: Clutter.AnimationMode.EASE_OUT_CUBIC,
                        });
                    }
                    return GLib.SOURCE_REMOVE;
                });
            }
        } else {
            this._card.opacity = 255;
            this._card.translation_y = 0;
        }

        if (this._hideTimeoutId) {
            GLib.source_remove(this._hideTimeoutId);
            this._hideTimeoutId = 0;
        }
        if (this._animIdleId) {
            GLib.source_remove(this._animIdleId);
            this._animIdleId = 0;
        }
        this._hideTimeoutId = GLib.timeout_add(GLib.PRIORITY_DEFAULT, OSD_TIMEOUT_MS, () => {
            this._hideTimeoutId = 0;
            this._hideFluentOsd();
            return GLib.SOURCE_REMOVE;
        });
    }

    _hideFluentOsd() {
        if (!this._card || !this._card.visible)
            return;

        const reduceAnim = this._settings?.get_boolean('reduce-animations') ?? false;
        this._card.remove_all_transitions();
        if (reduceAnim) {
            this._card.hide();
            return;
        }

        this._card.ease({
            opacity: 0,
            translation_y: 18,
            duration: 160,
            mode: Clutter.AnimationMode.EASE_IN_CUBIC,
            onComplete: () => {
                if (this._card) {
                    this._card.hide();
                    this._card.translation_y = 0;
                }
            },
        });
    }

    _drawRoundedPill(cr, x, y, w, h) {
        const r = Math.min(h / 2, w / 2);
        cr.newSubPath();
        cr.arc(x + w - r, y + r, r, -Math.PI / 2, Math.PI / 2);
        cr.arc(x + r, y + r, r, Math.PI / 2, (3 * Math.PI) / 2);
        cr.closePath();
    }

    _drawIcon(area) {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        if (width <= 0 || height <= 0) {
            cr.$dispose();
            return;
        }

        const isDark = this._isDarkScheme();
        const ink = isDark ? [0.96, 0.96, 0.96, 0.95] : [0.11, 0.11, 0.11, 0.92];
        const fraction = Math.clamp(this._state.level / (this._state.maxLevel || 1), 0, 1);
        const cx = width / 2;
        const cy = height / 2;

        cr.setSourceRGBA(...ink);
        cr.setLineCap(1);
        cr.setLineJoin(1);

        if (this._state.kind === 'brightness') {
            const coreR = 2.8 + fraction * 1.5;
            const innerR = coreR + 2.0;
            const outerR = innerR + 1.5 + fraction * 2.0;
            cr.arc(cx, cy, coreR, 0, Math.PI * 2);
            cr.fill();
            cr.setLineWidth(1.6);
            for (let i = 0; i < 8; i++) {
                const angle = (i * Math.PI) / 4;
                cr.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
                cr.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
            }
            cr.stroke();
        } else {
            cr.moveTo(cx - 6.0, cy - 2.3);
            cr.lineTo(cx - 3.0, cy - 2.3);
            cr.lineTo(cx + 0.5, cy - 5.2);
            cr.lineTo(cx + 0.5, cy + 5.2);
            cr.lineTo(cx - 3.0, cy + 2.3);
            cr.lineTo(cx - 6.0, cy + 2.3);
            cr.closePath();
            cr.fill();

            cr.setLineWidth(1.5);
            if (this._state.level <= 0.005) {
                cr.moveTo(cx + 2.8, cy - 2.6);
                cr.lineTo(cx + 7.0, cy + 2.6);
                cr.moveTo(cx + 7.0, cy - 2.6);
                cr.lineTo(cx + 2.8, cy + 2.6);
                cr.stroke();
            } else {
                const waves = fraction > 0.7 ? 3 : (fraction > 0.35 ? 2 : 1);
                for (let w = 1; w <= waves; w++) {
                    const r = 1.7 + w * 2.1;
                    cr.newSubPath();
                    cr.arc(cx + 0.8, cy, r, -Math.PI / 3.2, Math.PI / 3.2);
                }
                cr.stroke();
            }
        }

        cr.$dispose();
    }

    _drawBar(area) {
        const cr = area.get_context();
        const [width, height] = area.get_surface_size();
        if (width <= 0 || height <= 0) {
            cr.$dispose();
            return;
        }

        const isDark = this._isDarkScheme();
        const maxVal = this._state.maxLevel || 1.0;
        const val = this._state.level || 0;
        const fraction = Math.clamp(val / maxVal, 0, 1);
        const isOverdrive = maxVal > 1.0 && val > 1.001;

        const barH = 4;
        const barY = (height - barH) / 2;

        // Track
        if (isDark)
            cr.setSourceRGBA(1, 1, 1, 0.24);
        else
            cr.setSourceRGBA(0, 0, 0, 0.22);
        this._drawRoundedPill(cr, 0, barY, width, barH);
        cr.fill();

        // Active fill
        const fillW = Math.round(width * fraction);
        if (fillW > 0) {
            if (isOverdrive) {
                if (isDark)
                    cr.setSourceRGBA(1.0, 0.42, 0.44, 1.0);
                else
                    cr.setSourceRGBA(0.77, 0.17, 0.11, 1.0);
            } else {
                const accent = area.get_theme_node().get_foreground_color();
                cr.setSourceRGBA(
                    accent.red / 255,
                    accent.green / 255,
                    accent.blue / 255,
                    accent.alpha / 255
                );
            }
            this._drawRoundedPill(cr, 0, barY, Math.max(barH, fillW), barH);
            cr.fill();
        }

        cr.$dispose();
    }

    disable() {
        if (this._hideTimeoutId) {
            GLib.source_remove(this._hideTimeoutId);
            this._hideTimeoutId = 0;
        }
        if (this._animIdleId) {
            GLib.source_remove(this._animIdleId);
            this._animIdleId = 0;
        }
        if (this._origShow) {
            Main.osdWindowManager.show = this._origShow;
            this._origShow = null;
        }
        if (this._origShowAll) {
            Main.osdWindowManager.showAll = this._origShowAll;
            this._origShowAll = null;
        }
        if (this._settingsSignalId && this._settings) {
            this._settings.disconnect(this._settingsSignalId);
            this._settingsSignalId = 0;
        }
        if (this._interfaceSignalId && this._interfaceSettings) {
            this._interfaceSettings.disconnect(this._interfaceSignalId);
            this._interfaceSignalId = 0;
        }

        if (this._interfaceSettings) {
            this._interfaceSettings = null;
        }
        if (this._card) {
            if (this._blurEffect) {
                this._card.remove_effect(this._blurEffect);
                this._blurEffect = null;
            }
            this._card.destroy();
            this._card = null;
        }
        this._settings = null;
    }
}
