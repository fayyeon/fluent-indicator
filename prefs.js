import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import Adw from 'gi://Adw';

import {ExtensionPreferences} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

function findHeaderBar(widget) {
    if (widget instanceof Adw.HeaderBar)
        return widget;
    for (let child = widget.get_first_child(); child; child = child.get_next_sibling()) {
        const found = findHeaderBar(child);
        if (found)
            return found;
    }
    return null;
}

function addAboutButton(window, applicationName, website) {
    const headerBar = findHeaderBar(window);
    if (!headerBar)
        return;
    const infoBtn = new Gtk.Button({
        icon_name: 'info-outline-symbolic',
        tooltip_text: `About ${applicationName}`,
    });
    infoBtn.connect('clicked', () => {
        const about = new Adw.AboutDialog({
            application_name: applicationName,
            developer_name: 'fayyeon',
            website,
            license_type: Gtk.License.GPL_3_0,
        });
        about.present(window);
    });
    headerBar.pack_start(infoBtn);
}

export default class FluentIndicatorPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        addAboutButton(window, 'Fluent Indicator', 'https://github.com/fayyeon/fluent-indicator');
        const settings = this.getSettings();

        const page = new Adw.PreferencesPage({
            title: 'General',
            icon_name: 'preferences-system-symbolic',
        });
        window.add(page);

        const group = new Adw.PreferencesGroup({
            title: 'Appearance & Behavior',
        });
        page.add(group);

        const animSwitch = new Adw.SwitchRow({
            title: 'Reduce animations',
        });
        group.add(animSwitch);
        settings.bind('reduce-animations', animSwitch, 'active', Gio.SettingsBindFlags.DEFAULT);

        const transparencySwitch = new Adw.SwitchRow({
            title: 'Reduce transparency',
        });
        group.add(transparencySwitch);
        settings.bind('reduce-transparency', transparencySwitch, 'active', Gio.SettingsBindFlags.DEFAULT);
    }
}
