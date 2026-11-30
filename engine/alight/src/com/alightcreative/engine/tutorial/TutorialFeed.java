package com.alightcreative.engine.tutorial;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.stream.Collectors;

/**
 * Clean-room model and catalog manager for Alight Motion's tutorial and learning feed
 * (https://alightcreative.com/appdata/am/tutorial-data/android.json).
 */
public class TutorialFeed {

    public static final String CDN_FEED_URL = "https://alightcreative.com/appdata/am/tutorial-data/android.json";
    public static final String YOUTUBE_CHANNEL_URL = "https://www.youtube.com/channel/UCjObfxm37TU7zwqmuNXuamg";
    public static final String HELP_CENTER_URL = "https://alightcreative.com/amhelpcenter";
    public static final String SAMPLE_PROJECTS_URL = "https://alightcreative.com/amsampleprojects";
    public static final String USER_GUIDE_URL = "https://alightcreative.com/amuserguide";

    private final List<TutorialInfo> tutorials = new ArrayList<>();
    private final List<SampleProjectInfo> sampleProjects = new ArrayList<>();
    private final List<TipInfo> tips = new ArrayList<>();

    public TutorialFeed() {}

    public void addTutorial(TutorialInfo tutorial) {
        if (tutorial != null) {
            tutorials.add(tutorial);
        }
    }

    public void addSampleProject(SampleProjectInfo sampleProject) {
        if (sampleProject != null) {
            sampleProjects.add(sampleProject);
        }
    }

    public void addTip(TipInfo tip) {
        if (tip != null) {
            tips.add(tip);
        }
    }

    public List<TutorialInfo> getTutorials() {
        return Collections.unmodifiableList(tutorials);
    }

    public List<SampleProjectInfo> getSampleProjects() {
        return Collections.unmodifiableList(sampleProjects);
    }

    public List<TipInfo> getTips() {
        return Collections.unmodifiableList(tips);
    }

    public List<TutorialInfo> findTutorialsByCategory(String category) {
        if (category == null) return Collections.emptyList();
        return tutorials.stream()
                .filter(t -> category.equalsIgnoreCase(t.getCategory()))
                .collect(Collectors.toList());
    }

    public List<TutorialInfo> searchTutorials(String query) {
        if (query == null || query.trim().isEmpty()) return Collections.emptyList();
        String q = query.trim().toLowerCase();
        return tutorials.stream()
                .filter(t -> t.getTitle().toLowerCase().contains(q) || t.getDesc().toLowerCase().contains(q))
                .collect(Collectors.toList());
    }
}
