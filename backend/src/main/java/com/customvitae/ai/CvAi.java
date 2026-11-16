package com.customvitae.ai;

import com.customvitae.cv.JobAnalysis;
import com.customvitae.cv.MasterCv;

/** The three AI steps. Behind an interface so tests can run without the API. */
public interface CvAi {

    /** Turns pasted CV text into a structured master CV. */
    MasterCv importMaster(String text);

    /** Compares a job post with the master CV. */
    JobAnalysis analyze(MasterCv master, String jobPost);

    /** Proposes tailoring suggestions for the base CV. */
    TailorOutput tailor(MasterCv base, JobAnalysis analysis, String jobPost, String emphasis);
}
