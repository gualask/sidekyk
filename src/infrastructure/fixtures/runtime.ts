import type { RuntimePorts } from '@/infrastructure/runtime-ports';
import { fixtureNotes } from './notes';
import { fixtureProjectFolder } from './project-folder';
import { fixtureProjectList, fixtureProjectsPort } from './projects';
import type { Scenario } from './scenario';
import { fixtureSearchPort } from './search';
import { fixtureSettings } from './settings';
import { fixtureWindow } from './window';

/** What stands in for what comes from outside the page, in the console as `sidekykDev`. */
interface BrowserActions {
    /**
     * As `sidekyk <folder>` (`open_folder`): the project of that name, else one added for a folder
     * of that name; on screen, and the frontend told the list changed.
     */
    openFolder: (name: string) => void;
    /** As `git init` in the folder of the project of that name, its watcher telling the change. */
    gitInit: (name: string) => void;
    /** As its `.git` removed. */
    gitRemove: (name: string) => void;
    /** As an agent adding a card to the project of that name; refused while its access is off. */
    agentCreate: (name: string, text: string) => Promise<void>;
    /** As `wsl --shutdown` of the distro of the project of that name: started again by a read. */
    stopDistro: (name: string) => void;
    /**
     * As an agent writing a file of the project of that name, its watcher telling the change:
     * `text`, or the fixtures' later version of it (`fixture-files/edits/`), whose preview is
     * the backend's.
     */
    writeFile: (name: string, path: string, text?: string) => void;
    /** As the quick note's global shortcut: opens it, or closes it when open, as `Esc`. */
    quickNote: () => void;
}

/** Browser-safe ports for `?dev=…` fixtures: fixed data, no native backend. */
export function createBrowserRuntime(scenario: Scenario): {
    ports: RuntimePorts;
    actions: BrowserActions;
} {
    const projects = fixtureProjectList(scenario);
    const settings = fixtureSettings(scenario);
    const shownWindow = fixtureWindow();
    const notes = fixtureNotes(scenario, projects, shownWindow.openCapture);
    const projectsPort = fixtureProjectsPort(projects, notes);
    const projectFolder = fixtureProjectFolder(scenario, projects);
    return {
        ports: {
            notes,
            projects: projectsPort.port,
            projectFolder: projectFolder.port,
            search: fixtureSearchPort(projects, projectFolder.folders, notes),
            settings,
            ...shownWindow.ports,
        },
        actions: {
            openFolder: projectsPort.openFolder,
            gitInit: (name) => projectFolder.setKind(name, 'repository'),
            gitRemove: (name) => projectFolder.setKind(name, 'plain'),
            stopDistro: projectFolder.stopDistro,
            agentCreate: async (name, text) => {
                if (!(await settings.getSettings()).mcpEnabled) throw new Error('MCP disabled');
                return notes.agentCreate(name, text);
            },
            writeFile: projectFolder.writeFile,
            quickNote: shownWindow.toggleQuickNote,
        },
    };
}
