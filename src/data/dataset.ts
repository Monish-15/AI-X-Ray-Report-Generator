
export interface DummyXRayRecord {
    id: number;
    imagePath: string; // In a real scenario, this might point to a storage bucket URL
    report: {
        findings: string;
        impression: string;
    };
}

export const dummyDataset: DummyXRayRecord[] = [
    {
        id: 1,
        imagePath: '/dummy-images/xray-1.jpg',
        report: {
            findings: "- Lungs are clear and well-aerated.\n- No signs of pneumonia or tuberculosis.\n- Cardiac silhouette is within normal limits.",
            impression: "Normal chest X-ray with no acute **cardiopulmonary** abnormalities."
        }
    },
    {
        id: 2,
        imagePath: '/dummy-images/xray-2.jpg',
        report: {
            findings: "- Mild cardiomegaly is noted.\n- There are signs of pulmonary venous congestion.\n- Small bilateral pleural effusions are present.",
            impression: "Findings consistent with **congestive heart failure**."
        }
    },
    {
        id: 3,
        imagePath: '/dummy-images/xray-3.jpg',
        report: {
            findings: "- A dense consolidation is observed in the right lower lobe.\n- Air bronchograms are visible within the consolidation.\n- The left lung is clear.",
            impression: "Right lower lobe **pneumonia**."
        }
    },
    {
        id: 4,
        imagePath: '/dummy-images/xray-4.jpg',
        report: {
            findings: "- Hyperinflation of both lungs is present.\n- Flattening of the diaphragms is noted.\n- Increased bronchovascular markings.",
            impression: "Changes suggestive of **Chronic Obstructive Pulmonary Disease (COPD)**."
        }
    },
    {
        id: 5,
        imagePath: '/dummy-images/xray-5.jpg',
        report: {
            findings: "- No active lung disease identified.\n- Healed rib fractures on the left side, ribs 7 and 8.\n- Otherwise, unremarkable.",
            impression: "Evidence of old trauma, but no acute **pathology**."
        }
    },
];
